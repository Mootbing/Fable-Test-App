import type { ExplanationMode } from "@prisma/client";
import {
  inngest,
  documentUploaded,
  documentSolveAll,
  questionSolve,
  exportRequested,
} from "@/inngest/client";
import { db } from "@/lib/db";
import { storagePut } from "@/lib/storage";
import { analyzePdf, extractQuestions } from "@/lib/ai/extract";
import { generateSolution } from "@/lib/ai/solve";
import { renderExport, type ExportPayload } from "@/lib/export";
import { AI_MODEL, MAX_PDF_PAGES, type ExtractedQuestion } from "@/lib/types";

// Kept small so a dense problem set's full transcription (with shared context
// duplicated onto every dependent question) fits within the extraction call's
// 16K output-token budget; larger chunks deterministically die with
// stop_reason "max_tokens".
const EXTRACTION_SINGLE_PASS_MAX_PAGES = 10;
const EXTRACTION_CHUNK_SIZE = 10;

/** Question statuses that mean a solve run is still pending for the question. */
const PENDING_QUESTION_STATUSES = ["EXTRACTED", "GENERATING"] as const;

/**
 * If no non-excluded question is still pending (EXTRACTED/GENERATING), move the
 * document out of PROCESSING. FAILED questions are terminal — they must not
 * keep the document spinning forever; per-question FAILED badges surface the
 * error and the question page offers a per-solution retry.
 */
async function completeDocumentIfSettled(
  documentId: string
): Promise<{ remaining: number }> {
  const remaining = await db.question.count({
    where: {
      documentId,
      excluded: false,
      status: { in: [...PENDING_QUESTION_STATUSES] },
    },
  });
  if (remaining === 0) {
    await db.document.updateMany({
      where: { id: documentId },
      data: { status: "COMPLETED" },
    });
  }
  return { remaining };
}

async function fetchPdfBuffer(blobUrl: string): Promise<Buffer> {
  const res = await fetch(blobUrl);
  if (!res.ok) {
    throw new Error(
      `Failed to download PDF from blob storage (${res.status} ${res.statusText})`
    );
  }
  return Buffer.from(await res.arrayBuffer());
}

// ---------- 1. document/uploaded -> analyze + extract questions ----------

export const processDocument = inngest.createFunction(
  {
    id: "process-document",
    retries: 2,
    triggers: [{ event: documentUploaded }],
    onFailure: async ({ event, error }) => {
      const { documentId } = event.data.event.data as { documentId: string };
      await db.document.updateMany({
        where: { id: documentId },
        data: {
          status: "FAILED",
          error: `Question extraction failed: ${error.message}`,
        },
      });
    },
  },
  async ({ event, step }) => {
    const { documentId } = event.data;

    const document = await step.run("load-document", () =>
      db.document.findUnique({
        where: { id: documentId },
        select: { id: true, userId: true, blobUrl: true },
      })
    );
    if (!document) {
      return { skipped: true, reason: "document not found" };
    }

    const analysis = await step.run("analyze", async () => {
      const buffer = await fetchPdfBuffer(document.blobUrl);
      return analyzePdf(buffer);
    });

    if (analysis.pageCount > MAX_PDF_PAGES) {
      await step.run("mark-too-many-pages", () =>
        db.document.update({
          where: { id: documentId },
          data: {
            pageCount: analysis.pageCount,
            isScanned: analysis.isScanned,
            status: "FAILED",
            error: `This PDF has ${analysis.pageCount} pages, which exceeds the maximum of ${MAX_PDF_PAGES} pages. Please split it and upload a smaller file.`,
          },
        })
      );
      return { failed: true, reason: "too many pages" };
    }

    await step.run("mark-extracting", () =>
      db.document.update({
        where: { id: documentId },
        data: {
          pageCount: analysis.pageCount,
          isScanned: analysis.isScanned,
          status: "EXTRACTING",
          error: null,
        },
      })
    );

    // Extraction. Small documents go through in one pass; larger ones are
    // chunked into page ranges (1-20, 21-40, ...) with the full PDF attached
    // each time and Claude instructed to extract only questions beginning in
    // the range. Buffers are re-fetched inside each step because step.run
    // return values are JSON-serialized.
    const chunkResults: Array<{
      questions: ExtractedQuestion[];
      subjectHint: string | null;
      inputTokens: number;
      outputTokens: number;
    }> = [];

    if (analysis.pageCount <= EXTRACTION_SINGLE_PASS_MAX_PAGES) {
      const extraction = await step.run("extract", async () => {
        const buffer = await fetchPdfBuffer(document.blobUrl);
        const { result, inputTokens, outputTokens } = await extractQuestions(
          buffer,
          { isScanned: analysis.isScanned }
        );
        return {
          questions: result.questions,
          subjectHint: result.subjectHint,
          inputTokens,
          outputTokens,
        };
      });
      chunkResults.push(extraction);
    } else {
      for (
        let pageStart = 1;
        pageStart <= analysis.pageCount;
        pageStart += EXTRACTION_CHUNK_SIZE
      ) {
        const pageEnd = Math.min(
          pageStart + EXTRACTION_CHUNK_SIZE - 1,
          analysis.pageCount
        );
        const extraction = await step.run(
          `extract-pages-${pageStart}-${pageEnd}`,
          async () => {
            const buffer = await fetchPdfBuffer(document.blobUrl);
            const { result, inputTokens, outputTokens } =
              await extractQuestions(buffer, {
                pageStart,
                pageEnd,
                isScanned: analysis.isScanned,
              });
            return {
              questions: result.questions,
              subjectHint: result.subjectHint,
              inputTokens,
              outputTokens,
            };
          }
        );
        chunkResults.push(extraction);
      }
    }

    const allQuestions = chunkResults.flatMap((chunk) => chunk.questions);
    const subjectHint =
      chunkResults.map((chunk) => chunk.subjectHint).find((s) => s !== null) ??
      null;
    const totalInputTokens = chunkResults.reduce(
      (sum, chunk) => sum + chunk.inputTokens,
      0
    );
    const totalOutputTokens = chunkResults.reduce(
      (sum, chunk) => sum + chunk.outputTokens,
      0
    );

    await step.run("save", async () => {
      await db.$transaction([
        db.question.deleteMany({ where: { documentId } }),
        db.question.createMany({
          data: allQuestions.map((q, index) => ({
            documentId,
            index,
            number: q.number,
            contentMd: q.contentMd,
            contextMd: q.contextMd,
            subject: q.subject,
            pageStart: q.pageStart,
            pageEnd: q.pageEnd,
          })),
        }),
        db.document.update({
          where: { id: documentId },
          data: { status: "REVIEW", subjectHint },
        }),
        db.usageEvent.create({
          data: {
            userId: document.userId,
            kind: "extraction",
            documentId,
            model: AI_MODEL,
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
          },
        }),
      ]);
      return { questionCount: allQuestions.length };
    });

    return { questionCount: allQuestions.length, subjectHint };
  }
);

// ---------- 2. document/solve-all -> fan out question/solve ----------

export const solveAll = inngest.createFunction(
  {
    id: "solve-all-questions",
    retries: 2,
    triggers: [{ event: documentSolveAll }],
    onFailure: async ({ event, error }) => {
      const { documentId } = event.data.event.data as { documentId: string };
      await db.document.updateMany({
        where: { id: documentId },
        data: {
          status: "FAILED",
          error: `Solution generation could not be started: ${error.message}`,
        },
      });
    },
  },
  async ({ event, step }) => {
    const { documentId, mode } = event.data;

    await step.run("mark-processing", async () => {
      await db.document.updateMany({
        where: { id: documentId },
        data: { status: "PROCESSING", error: null },
      });
      // Reset the questions being dispatched so the completion roll-up counts
      // them as pending. Without this, a re-run in a second explanation mode
      // sees the prior run's COMPLETED statuses and marks the document
      // COMPLETED while most of the new mode's solutions are still queued.
      await db.question.updateMany({
        where: { documentId, excluded: false },
        data: { status: "GENERATING", error: null },
      });
    });

    const questions = await step.run("load-questions", () =>
      db.question.findMany({
        where: { documentId, excluded: false },
        orderBy: { index: "asc" },
        select: { id: true },
      })
    );

    if (questions.length === 0) {
      // Vacuously complete: there is nothing to solve.
      await step.run("complete-empty-document", () =>
        db.document.updateMany({
          where: { id: documentId },
          data: { status: "COMPLETED" },
        })
      );
      return { dispatched: 0 };
    }

    await step.sendEvent(
      "fan-out",
      questions.map((q) => questionSolve.create({ questionId: q.id, mode }))
    );

    return { dispatched: questions.length };
  }
);

// ---------- 3. question/solve -> generate one solution ----------

export const solveQuestion = inngest.createFunction(
  {
    id: "solve-question",
    retries: 2,
    concurrency: { limit: 4 },
    triggers: [{ event: questionSolve }],
    onFailure: async ({ event, error }) => {
      const { questionId, mode } = event.data.event.data as {
        questionId: string;
        mode: ExplanationMode;
      };
      const message = `Solution generation failed: ${error.message}`;
      await db.solution.updateMany({
        where: { questionId, mode },
        data: { status: "FAILED", error: message },
      });
      await db.question.updateMany({
        where: { id: questionId },
        data: { status: "FAILED", error: message },
      });
      // A permanently failed question is terminal for the solve run: re-check
      // document completion here too, so one failed question can't strand the
      // document in PROCESSING forever.
      const question = await db.question.findUnique({
        where: { id: questionId },
        select: { documentId: true },
      });
      if (question) {
        await completeDocumentIfSettled(question.documentId);
      }
    },
  },
  async ({ event, step }) => {
    const { questionId, mode } = event.data;

    const question = await step.run("load-question", () =>
      db.question.findUnique({
        where: { id: questionId },
        select: {
          id: true,
          documentId: true,
          number: true,
          contentMd: true,
          contextMd: true,
          subject: true,
          excluded: true,
          document: { select: { userId: true } },
        },
      })
    );
    if (!question) {
      return { skipped: true, reason: "question not found" };
    }
    if (question.excluded) {
      return { skipped: true, reason: "question excluded during review" };
    }

    await step.run("mark-generating", async () => {
      await db.solution.upsert({
        where: { questionId_mode: { questionId, mode } },
        create: { questionId, mode, status: "GENERATING" },
        update: { status: "GENERATING", error: null },
      });
      await db.question.update({
        where: { id: questionId },
        data: { status: "GENERATING", error: null },
      });
    });

    const generated = await step.run("generate", () =>
      generateSolution({
        number: question.number,
        contentMd: question.contentMd,
        contextMd: question.contextMd,
        subject: question.subject,
        mode,
      })
    );

    await step.run("save", async () => {
      await db.solution.update({
        where: { questionId_mode: { questionId, mode } },
        data: {
          status: "COMPLETED",
          solutionMd: generated.result.solutionMd,
          keyConceptsMd: generated.result.keyConceptsMd,
          commonMistakesMd: generated.result.commonMistakesMd,
          summaryMd: generated.result.summaryMd,
          model: AI_MODEL,
          inputTokens: generated.inputTokens,
          outputTokens: generated.outputTokens,
          error: null,
        },
      });
      await db.question.update({
        where: { id: questionId },
        data: { status: "COMPLETED", error: null },
      });
      await db.usageEvent.create({
        data: {
          userId: question.document.userId,
          kind: "solution",
          questionId,
          documentId: question.documentId,
          model: AI_MODEL,
          inputTokens: generated.inputTokens,
          outputTokens: generated.outputTokens,
        },
      });
    });

    const completion = await step.run("maybe-complete-document", () =>
      completeDocumentIfSettled(question.documentId)
    );

    return { questionId, mode, remaining: completion.remaining };
  }
);

// ---------- 4. export/requested -> render and store the export file ----------

export const generateExport = inngest.createFunction(
  {
    id: "generate-export",
    retries: 1,
    triggers: [{ event: exportRequested }],
    onFailure: async ({ event, error }) => {
      const { exportId } = event.data.event.data as { exportId: string };
      await db.export.updateMany({
        where: { id: exportId },
        data: { status: "FAILED", error: `Export failed: ${error.message}` },
      });
    },
  },
  async ({ event, step }) => {
    const { exportId } = event.data;

    const exportInfo = await step.run("load-export", async () => {
      const record = await db.export.findUnique({
        where: { id: exportId },
        select: { id: true, userId: true, documentId: true },
      });
      if (!record) return null;
      return { userId: record.userId, documentId: record.documentId };
    });
    if (!exportInfo) {
      return { skipped: true, reason: "export not found" };
    }
    if (!exportInfo.documentId) {
      await step.run("mark-missing-document", () =>
        db.export.updateMany({
          where: { id: exportId },
          data: {
            status: "FAILED",
            error: "The document for this export no longer exists.",
          },
        })
      );
      return { failed: true, reason: "document missing" };
    }

    await step.run("mark-processing", () =>
      db.export.update({
        where: { id: exportId },
        data: { status: "PROCESSING", error: null },
      })
    );

    // Render, upload, and finalize in a single step: the rendered Buffer
    // cannot cross step boundaries (step results are JSON-serialized), so the
    // export record and document are re-fetched fresh inside this step.
    const uploaded = await step.run("render-and-upload", async () => {
      const exportRecord = await db.export.findUnique({
        where: { id: exportId },
      });
      if (!exportRecord || !exportRecord.documentId) {
        throw new Error("Export record disappeared before rendering");
      }

      // Ownership check: the document must belong to the export's owner.
      const document = await db.document.findFirst({
        where: { id: exportRecord.documentId, userId: exportRecord.userId },
      });
      if (!document) {
        throw new Error(
          "Document for this export was not found for the requesting user"
        );
      }

      const questions = await db.question.findMany({
        where: { documentId: document.id, excluded: false },
        orderBy: { index: "asc" },
        include: { solutions: { where: { mode: exportRecord.mode } } },
      });

      const payload: ExportPayload = { exportRecord, document, questions };
      const { buffer, filename, contentType } = await renderExport(payload);

      const blob = await storagePut(
        "exports/" + exportRecord.userId + "/" + filename,
        buffer,
        { contentType }
      );

      await db.export.update({
        where: { id: exportId },
        data: { status: "COMPLETED", blobUrl: blob.url, filename, error: null },
      });

      return { blobUrl: blob.url, filename };
    });

    await step.run("record-usage", () =>
      db.usageEvent.create({
        data: {
          userId: exportInfo.userId,
          kind: "export",
          documentId: exportInfo.documentId,
        },
      })
    );

    return { exportId, blobUrl: uploaded.blobUrl, filename: uploaded.filename };
  }
);

export const functions = [
  processDocument,
  solveAll,
  solveQuestion,
  generateExport,
];
