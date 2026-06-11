import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ExplanationMode, Question, Solution } from "@prisma/client";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
  ScanText,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPLANATION_MODES } from "@/lib/types";
import {
  deleteDocument,
  retryExtraction,
  solveDocument,
} from "@/lib/actions/documents";
import { ExportDialog } from "@/components/export-dialog";
import { Markdown } from "@/components/markdown";
import { Poller } from "@/components/poller";
import { QuestionReviewCard } from "@/components/question-review-card";
import { StatusBadge } from "@/components/status-badge";

export const metadata = { title: "Document — Study Forge" };

const MODE_ORDER: ExplanationMode[] = ["CONCISE", "STANDARD", "DETAILED"];

type QuestionWithSolutions = Question & { solutions: Solution[] };

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Plain-text excerpt of a markdown question body for compact list rows. */
function excerpt(md: string, max = 150): string {
  const text = md
    .replace(/\$\$([\s\S]*?)\$\$/g, " $1 ")
    .replace(/\$([^$\n]*)\$/g, " $1 ")
    .replace(/[#*_>`|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

function questionLabel(q: { number: string | null; index: number }): string {
  return q.number ? `Question ${q.number}` : `Question ${q.index + 1}`;
}

const SOLUTION_CHIP_STYLES: Record<Solution["status"], string> = {
  COMPLETED: "bg-emerald-100 text-emerald-800",
  GENERATING: "bg-amber-100 text-amber-800",
  FAILED: "bg-red-100 text-red-800",
};

function ModeRadioGroup({
  defaultMode = "STANDARD",
}: {
  defaultMode?: ExplanationMode;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {MODE_ORDER.map((mode) => (
        <label key={mode} className="cursor-pointer">
          <input
            type="radio"
            name="mode"
            value={mode}
            defaultChecked={mode === defaultMode}
            className="peer sr-only"
          />
          <span className="flex h-full flex-col gap-1 rounded-lg border border-ink-200 bg-white p-3 transition-colors peer-checked:border-accent-500 peer-checked:bg-accent-50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 hover:border-ink-300">
            <span className="text-sm font-semibold text-ink-900">
              {EXPLANATION_MODES[mode].label}
            </span>
            <span className="text-xs leading-snug text-ink-500">
              {EXPLANATION_MODES[mode].description}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const document = await db.document.findFirst({
    where: { id, userId: session.user.id },
    include: {
      questions: {
        orderBy: { index: "asc" },
        include: { solutions: true },
      },
    },
  });
  if (!document) notFound();

  const questions: QuestionWithSolutions[] = document.questions;
  const included = questions.filter((q) => !q.excluded);
  const excludedQuestions = questions.filter((q) => q.excluded);
  const completedModes = MODE_ORDER.filter((mode) =>
    questions.some((q) =>
      q.solutions.some((s) => s.mode === mode && s.status === "COMPLETED")
    )
  );

  async function generateAction(formData: FormData) {
    "use server";
    const raw = formData.get("mode");
    const mode: ExplanationMode =
      raw === "CONCISE" || raw === "DETAILED" ? raw : "STANDARD";
    await solveDocument(id, mode);
  }

  async function retryAction() {
    "use server";
    await retryExtraction(id);
  }

  const deleteAction = deleteDocument.bind(null, document.id);

  const metaParts = [
    `Uploaded ${formatDate(document.createdAt)}`,
    document.pageCount !== null
      ? `${document.pageCount} page${document.pageCount === 1 ? "" : "s"}`
      : null,
    document.subjectHint,
  ].filter(Boolean);

  return (
    <div>
      {/* Header */}
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-600 transition-colors hover:text-ink-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Dashboard
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight break-words text-ink-950 sm:text-3xl">
            {document.filename}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-500">
            <StatusBadge status={document.status} />
            <span>{metaParts.join(" · ")}</span>
            {document.isScanned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink-600 uppercase">
                <ScanText className="h-3 w-3" aria-hidden />
                Scanned (OCR)
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {completedModes.length > 0 && (
            <ExportDialog
              documentId={document.id}
              availableModes={completedModes}
            />
          )}

          <details className="relative">
            <summary className="summary-plain inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50">
              <Trash2 className="h-4 w-4" aria-hidden />
              Delete
            </summary>
            <div className="paper-card absolute right-0 z-30 mt-2 w-72 p-4">
              <p className="text-sm font-semibold text-ink-900">
                Delete this document?
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-600">
                The uploaded PDF, every extracted question, and all generated
                solutions will be permanently removed. This can&apos;t be
                undone.
              </p>
              <form action={deleteAction} className="mt-3">
                <button
                  type="submit"
                  className="w-full rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700"
                >
                  Delete permanently
                </button>
              </form>
            </div>
          </details>
        </div>
      </div>

      {/* ---------- UPLOADED / EXTRACTING ---------- */}
      {(document.status === "UPLOADED" || document.status === "EXTRACTING") && (
        <section className="paper-card mt-8 flex flex-col items-center px-6 py-16 text-center">
          <Poller />
          <LoaderCircle
            className="h-10 w-10 animate-spin text-accent-600"
            aria-hidden
          />
          <h2 className="font-display mt-5 text-xl font-semibold text-ink-950">
            Reading your PDF and identifying questions…
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-500">
            This usually takes under a minute. Scanned pages take a little
            longer because each page is read with vision OCR. This page updates
            automatically.
          </p>
        </section>
      )}

      {/* ---------- REVIEW ---------- */}
      {document.status === "REVIEW" &&
        (questions.length === 0 ? (
          <section className="paper-card mt-8 border-l-4 border-l-amber-500 p-8">
            <h2 className="font-display text-xl font-semibold text-ink-950">
              No questions were found in this PDF
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-600">
              The extraction finished, but no individual questions could be
              identified. This can happen with cover pages, answer keys, or
              very low-quality scans. Delete this document and try uploading a
              file that contains the problem statements themselves.
            </p>
          </section>
        ) : (
          <section className="mt-8">
            <div className="paper-card border-l-4 border-l-accent-500 px-5 py-4">
              <h2 className="font-display text-lg font-semibold text-ink-950">
                Review the extracted questions before generating solutions
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-600">
                Fix anything the extraction got wrong and exclude questions you
                don&apos;t need — excluded questions are skipped entirely.
              </p>
            </div>

            <div className="mt-5 space-y-4">
              {questions.map((q) => (
                <QuestionReviewCard
                  key={q.id}
                  question={{
                    id: q.id,
                    index: q.index,
                    number: q.number,
                    contentMd: q.contentMd,
                    contextMd: q.contextMd,
                    excluded: q.excluded,
                  }}
                />
              ))}
            </div>

            {/* Sticky action bar */}
            <div className="paper-card sticky bottom-4 z-30 mt-6 p-4 shadow-lg">
              <form action={generateAction} className="flex flex-col gap-4">
                <fieldset>
                  <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                    Explanation depth
                  </legend>
                  <ModeRadioGroup />
                </fieldset>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-ink-500">
                    Solutions are AI-generated study aids and are always
                    labeled as such.
                  </p>
                  <button
                    type="submit"
                    disabled={included.length === 0}
                    className="inline-flex items-center gap-2 rounded-md bg-accent-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden />
                    Generate solutions for {included.length} question
                    {included.length === 1 ? "" : "s"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        ))}

      {/* ---------- PROCESSING ---------- */}
      {document.status === "PROCESSING" && (
        <section className="mt-8">
          <Poller />
          <div className="paper-card px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-ink-950">
                Generating solutions…
              </h2>
              <span className="text-sm font-semibold text-ink-600">
                {included.filter((q) => q.status === "COMPLETED").length} of{" "}
                {included.length} done
              </span>
            </div>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-ink-100"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={included.length}
              aria-valuenow={
                included.filter((q) => q.status === "COMPLETED").length
              }
            >
              <div
                className="h-full rounded-full bg-accent-500 transition-all"
                style={{
                  width: `${
                    included.length === 0
                      ? 0
                      : Math.round(
                          (included.filter((q) => q.status === "COMPLETED")
                            .length /
                            included.length) *
                            100
                        )
                  }%`,
                }}
              />
            </div>
            <p className="mt-2 text-xs text-ink-500">
              This page updates automatically while solutions are written.
            </p>
          </div>

          <ul className="mt-5 space-y-2.5">
            {questions.map((q) => {
              const row = (
                <>
                  <span className="font-display flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md bg-ink-900 px-1.5 text-sm font-semibold text-paper">
                    {q.index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-900">
                      {questionLabel(q)}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink-500">
                      {excerpt(q.contentMd)}
                    </p>
                    {q.status === "FAILED" && q.error && (
                      <p className="mt-1 text-xs text-red-700">{q.error}</p>
                    )}
                  </div>
                  {q.excluded ? (
                    <span className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-semibold text-ink-600">
                      Excluded
                    </span>
                  ) : (
                    <StatusBadge status={q.status} />
                  )}
                </>
              );
              return (
                <li key={q.id}>
                  {q.excluded ? (
                    <div className="paper-card flex items-center gap-4 px-5 py-3.5 opacity-55">
                      {row}
                    </div>
                  ) : (
                    // Link to the question page so its per-solution Retry
                    // button stays reachable while the document processes.
                    <Link
                      href={`/documents/${document.id}/questions/${q.id}`}
                      className="paper-card flex items-center gap-4 px-5 py-3.5 transition-shadow hover:shadow-md"
                    >
                      {row}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ---------- COMPLETED (full or partial) ---------- */}
      {document.status === "COMPLETED" && (
        <section className="mt-8">
          <div className="space-y-4">
            {included.map((q) => {
              const orderedSolutions = MODE_ORDER.map((mode) =>
                q.solutions.find((s) => s.mode === mode)
              ).filter((s): s is Solution => Boolean(s));

              return (
                <Link
                  key={q.id}
                  href={`/documents/${document.id}/questions/${q.id}`}
                  className="paper-card group block px-5 py-4 transition-shadow hover:shadow-md"
                >
                  <div className="flex items-start gap-4">
                    <span className="font-display flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md bg-ink-900 px-1.5 text-sm font-semibold text-paper">
                      {q.index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-ink-900">
                          {questionLabel(q)}
                        </h3>
                        {orderedSolutions.map((s) => (
                          <span
                            key={s.id}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${SOLUTION_CHIP_STYLES[s.status]}`}
                          >
                            {EXPLANATION_MODES[s.mode].label}
                            {s.status === "GENERATING"
                              ? " · writing…"
                              : s.status === "FAILED"
                                ? " · failed"
                                : ""}
                          </span>
                        ))}
                      </div>
                      <div className="relative mt-2 max-h-20 overflow-hidden">
                        <Markdown className="text-sm">{q.contentMd}</Markdown>
                        <div
                          className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-transparent"
                          aria-hidden
                        />
                      </div>
                    </div>
                    <ChevronRight
                      className="mt-1 h-4.5 w-4.5 shrink-0 text-ink-300 transition-colors group-hover:text-ink-600"
                      aria-hidden
                    />
                  </div>
                </Link>
              );
            })}
          </div>

          {excludedQuestions.length > 0 && (
            <details className="mt-5">
              <summary className="summary-plain inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-ink-500 transition-colors hover:text-ink-800">
                <ChevronDown className="h-4 w-4" aria-hidden />
                Excluded questions ({excludedQuestions.length})
              </summary>
              <ul className="mt-3 space-y-2">
                {excludedQuestions.map((q) => (
                  <li
                    key={q.id}
                    className="paper-card flex items-center gap-4 px-5 py-3 opacity-55"
                  >
                    <span className="font-display flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md bg-ink-200 px-1.5 text-sm font-semibold text-ink-700">
                      {q.index + 1}
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm text-ink-600">
                      {excerpt(q.contentMd)}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {/* Generate remaining / regenerate */}
          <div className="paper-card mt-6 p-5">
            <h2 className="font-display text-base font-semibold text-ink-950">
              Generate more solutions
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-600">
              Run another depth for every included question — questions that
              already have that depth are regenerated with a fresh solution.
            </p>
            <form action={generateAction} className="mt-4 flex flex-col gap-4">
              <ModeRadioGroup
                defaultMode={
                  MODE_ORDER.find((m) => !completedModes.includes(m)) ??
                  "STANDARD"
                }
              />
              <div>
                <button
                  type="submit"
                  disabled={included.length === 0}
                  className="inline-flex items-center gap-2 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" aria-hidden />
                  Generate solutions for {included.length} question
                  {included.length === 1 ? "" : "s"}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* ---------- FAILED ---------- */}
      {document.status === "FAILED" && (
        <section className="paper-card mt-8 border-l-4 border-l-red-500 p-8">
          <div className="flex items-start gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-600">
              <TriangleAlert className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold text-ink-950">
                Something went wrong with this document
              </h2>
              <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink-700">
                {document.error ??
                  "An unknown error occurred while processing this PDF."}
              </p>
              <form action={retryAction} className="mt-5">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden />
                  Retry extraction
                </button>
              </form>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
