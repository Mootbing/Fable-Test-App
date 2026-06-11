"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { DocumentStatus, ExplanationMode } from "@prisma/client";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { storageDelete } from "@/lib/storage";
import { inngest } from "@/inngest/client";

export type ActionResult = { ok: true } | { ok: false; error: string };

const MAX_QUESTION_CHARS = 20_000;

/** Document states in which review edits (content / exclusion) are allowed. */
const EDITABLE_STATUSES: DocumentStatus[] = ["REVIEW", "COMPLETED"];

/** Document states from which solution generation may be (re)started. */
const SOLVABLE_STATUSES: DocumentStatus[] = [
  "REVIEW",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
];

const VALID_MODES: ExplanationMode[] = ["CONCISE", "STANDARD", "DETAILED"];

async function requireUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

function revalidateDocumentPaths(documentId: string) {
  revalidatePath("/dashboard");
  revalidatePath(`/documents/${documentId}`);
}

// ---------- Question review ----------

export async function updateQuestion(
  questionId: string,
  contentMd: string
): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "You must be signed in." };

  const trimmed = contentMd.trim();
  if (!trimmed) {
    return { ok: false, error: "Question text cannot be empty." };
  }
  if (trimmed.length > MAX_QUESTION_CHARS) {
    return {
      ok: false,
      error: `Question text is too long (max ${MAX_QUESTION_CHARS.toLocaleString("en-US")} characters).`,
    };
  }

  const question = await db.question.findFirst({
    where: { id: questionId, document: { userId } },
    select: { id: true, documentId: true, document: { select: { status: true } } },
  });
  if (!question) return { ok: false, error: "Question not found." };
  if (!EDITABLE_STATUSES.includes(question.document.status)) {
    return {
      ok: false,
      error: "This document is being processed right now — try again when it finishes.",
    };
  }

  await db.question.update({
    where: { id: question.id },
    data: { contentMd: trimmed },
  });

  revalidateDocumentPaths(question.documentId);
  revalidatePath(`/documents/${question.documentId}/questions/${question.id}`);
  return { ok: true };
}

export async function setQuestionExcluded(
  questionId: string,
  excluded: boolean
): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "You must be signed in." };

  const question = await db.question.findFirst({
    where: { id: questionId, document: { userId } },
    select: { id: true, documentId: true, document: { select: { status: true } } },
  });
  if (!question) return { ok: false, error: "Question not found." };
  if (!EDITABLE_STATUSES.includes(question.document.status)) {
    return {
      ok: false,
      error: "This document is being processed right now — try again when it finishes.",
    };
  }

  await db.question.update({
    where: { id: question.id },
    data: { excluded },
  });

  revalidateDocumentPaths(question.documentId);
  return { ok: true };
}

// ---------- Solution generation ----------

export async function solveDocument(
  documentId: string,
  mode: ExplanationMode
): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "You must be signed in." };
  if (!VALID_MODES.includes(mode)) {
    return { ok: false, error: "Unknown explanation mode." };
  }

  const document = await db.document.findFirst({
    where: { id: documentId, userId },
    select: {
      id: true,
      status: true,
      _count: { select: { questions: { where: { excluded: false } } } },
    },
  });
  if (!document) return { ok: false, error: "Document not found." };
  if (!SOLVABLE_STATUSES.includes(document.status)) {
    return {
      ok: false,
      error: "Questions are still being extracted — try again in a moment.",
    };
  }
  if (document._count.questions === 0) {
    return {
      ok: false,
      error:
        "Every question is excluded. Include at least one question before generating solutions.",
    };
  }

  // Send the event before flipping the status: if the send fails, the action
  // errors and the document is not stranded in PROCESSING with no job running.
  // (The solve-all job marks the document PROCESSING itself, so the eager
  // update below is only for immediate UI feedback.)
  await inngest.send({
    name: "document/solve-all",
    data: { documentId: document.id, mode },
  });
  await db.document.update({
    where: { id: document.id },
    data: { status: "PROCESSING", error: null },
  });

  revalidateDocumentPaths(document.id);
  return { ok: true };
}

export async function solveQuestion(
  questionId: string,
  mode: ExplanationMode
): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "You must be signed in." };
  if (!VALID_MODES.includes(mode)) {
    return { ok: false, error: "Unknown explanation mode." };
  }

  const question = await db.question.findFirst({
    where: { id: questionId, document: { userId } },
    select: {
      id: true,
      documentId: true,
      excluded: true,
      document: { select: { status: true } },
    },
  });
  if (!question) return { ok: false, error: "Question not found." };
  if (question.excluded) {
    return {
      ok: false,
      error: "This question is excluded. Include it before generating a solution.",
    };
  }
  if (!SOLVABLE_STATUSES.includes(question.document.status)) {
    return {
      ok: false,
      error: "Questions are still being extracted — try again in a moment.",
    };
  }

  // Mark the question (and the solution slot for this mode) as in-flight so
  // the UI reflects progress immediately; the background job upserts the same
  // rows, so this is idempotent.
  await db.$transaction([
    db.solution.upsert({
      where: { questionId_mode: { questionId: question.id, mode } },
      create: { questionId: question.id, mode, status: "GENERATING" },
      update: { status: "GENERATING", error: null },
    }),
    db.question.update({
      where: { id: question.id },
      data: { status: "GENERATING", error: null },
    }),
  ]);
  await inngest.send({
    name: "question/solve",
    data: { questionId: question.id, mode },
  });

  revalidateDocumentPaths(question.documentId);
  revalidatePath(`/documents/${question.documentId}/questions/${question.id}`);
  return { ok: true };
}

// ---------- Extraction retry ----------

export async function retryExtraction(documentId: string): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) return { ok: false, error: "You must be signed in." };

  const document = await db.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true, status: true },
  });
  if (!document) return { ok: false, error: "Document not found." };
  if (document.status !== "FAILED") {
    return { ok: false, error: "Extraction can only be retried after a failure." };
  }

  await db.document.update({
    where: { id: document.id },
    data: { status: "UPLOADED", error: null },
  });
  await inngest.send({
    name: "document/uploaded",
    data: { documentId: document.id },
  });

  revalidateDocumentPaths(document.id);
  return { ok: true };
}

// ---------- Deletion ----------

export async function deleteDocument(documentId: string): Promise<void> {
  const userId = await requireUserId();
  if (!userId) redirect("/login");

  const document = await db.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true, blobUrl: true },
  });
  if (!document) {
    // Already gone (double submit, stale tab) — just land on the dashboard.
    redirect("/dashboard");
  }

  // Exports rendered from this document contain every question and solution;
  // remove their blobs and rows too, so deleting a document really deletes
  // everything derived from it (as the settings page promises).
  const exports = await db.export.findMany({
    where: { documentId: document.id, userId },
    select: { id: true, blobUrl: true },
  });

  const blobUrls = [
    document.blobUrl,
    ...exports.map((e) => e.blobUrl).filter((url): url is string => !!url),
  ];
  for (const url of blobUrls) {
    try {
      await storageDelete(url);
    } catch {
      // The blob may already be gone; never block deletion on storage cleanup.
    }
  }

  await db.$transaction([
    db.export.deleteMany({ where: { id: { in: exports.map((e) => e.id) } } }),
    db.document.delete({ where: { id: document.id } }),
  ]);

  revalidatePath("/dashboard");
  revalidatePath("/exports");
  redirect("/dashboard");
}
