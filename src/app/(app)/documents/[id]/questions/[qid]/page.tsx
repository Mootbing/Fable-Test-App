import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ExplanationMode, Solution } from "@prisma/client";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPLANATION_MODES } from "@/lib/types";
import { solveQuestion } from "@/lib/actions/documents";
import { Markdown } from "@/components/markdown";
import { Poller } from "@/components/poller";

export const metadata = { title: "Question — Study Forge" };

const MODE_ORDER: ExplanationMode[] = ["CONCISE", "STANDARD", "DETAILED"];

function isExplanationMode(value: unknown): value is ExplanationMode {
  return value === "CONCISE" || value === "STANDARD" || value === "DETAILED";
}

const TAB_DOT_STYLES: Record<Solution["status"] | "MISSING", string> = {
  COMPLETED: "bg-emerald-500",
  GENERATING: "bg-amber-500 animate-blink",
  FAILED: "bg-red-500",
  MISSING: "border border-ink-300 bg-transparent",
};

function SolutionSection({
  title,
  icon: Icon,
  body,
}: {
  title: string;
  icon: typeof BookOpen;
  body: string;
}) {
  return (
    <section className="paper-card">
      <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <span className="h-5 w-0.5 rounded-full bg-rule" aria-hidden />
        <Icon className="h-4.5 w-4.5 text-accent-600" aria-hidden />
        <h3 className="font-display text-base font-semibold text-ink-900">
          {title}
        </h3>
      </header>
      <div className="px-5 py-4">
        <Markdown>{body}</Markdown>
      </div>
    </section>
  );
}

export default async function QuestionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; qid: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ id, qid }, sp] = await Promise.all([params, searchParams]);
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const question = await db.question.findFirst({
    where: { id: qid, documentId: id, document: { userId: session.user.id } },
    include: { solutions: true, document: true },
  });
  if (!question) notFound();

  const siblings = await db.question.findMany({
    where: { documentId: id },
    orderBy: { index: "asc" },
    select: { id: true, index: true, number: true },
  });
  const position = siblings.findIndex((s) => s.id === question.id);
  const prev = position > 0 ? siblings[position - 1] : null;
  const next =
    position >= 0 && position < siblings.length - 1
      ? siblings[position + 1]
      : null;

  const solutionsByMode = new Map<ExplanationMode, Solution>(
    question.solutions.map((s) => [s.mode, s])
  );

  const requested = sp.mode?.toUpperCase();
  const fallbackMode =
    MODE_ORDER.find((m) => solutionsByMode.get(m)?.status === "COMPLETED") ??
    MODE_ORDER.find((m) => solutionsByMode.has(m)) ??
    "STANDARD";
  const activeMode: ExplanationMode = isExplanationMode(requested)
    ? requested
    : fallbackMode;
  const activeSolution = solutionsByMode.get(activeMode);
  const anyGenerating = question.solutions.some(
    (s) => s.status === "GENERATING"
  );

  const label = question.number
    ? `Question ${question.number}`
    : `Question ${question.index + 1}`;

  async function generateSolutionAction(formData: FormData) {
    "use server";
    const mode = formData.get("mode");
    if (isExplanationMode(mode)) {
      await solveQuestion(qid, mode);
    }
  }

  return (
    <div>
      {anyGenerating && <Poller />}

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm">
        <Link
          href="/dashboard"
          className="font-semibold text-ink-500 transition-colors hover:text-ink-900"
        >
          Dashboard
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-ink-300" aria-hidden />
        <Link
          href={`/documents/${question.documentId}`}
          className="max-w-64 truncate font-semibold text-ink-500 transition-colors hover:text-ink-900"
          title={question.document.filename}
        >
          {question.document.filename}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-ink-300" aria-hidden />
        <span className="font-semibold text-ink-900">{label}</span>
      </nav>

      <h1 className="font-display mt-4 text-2xl font-semibold tracking-tight text-ink-950 sm:text-3xl">
        {label}
      </h1>

      {/* Question */}
      <article className="paper-card mt-5">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="h-5 w-0.5 rounded-full bg-rule" aria-hidden />
          <h2 className="font-display text-base font-semibold text-ink-900">
            The question
          </h2>
          {question.subject && (
            <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink-600 uppercase">
              {question.subject}
            </span>
          )}
        </header>
        <div className="px-5 py-4">
          {question.contextMd && (
            <div className="mb-4 rounded-md border-l-2 border-ink-200 bg-paper-soft px-4 py-3">
              <p className="mb-1 text-[11px] font-semibold tracking-wide text-ink-500 uppercase">
                Shared context
              </p>
              <Markdown className="text-sm text-ink-600">
                {question.contextMd}
              </Markdown>
            </div>
          )}
          <Markdown>{question.contentMd}</Markdown>
        </div>
      </article>

      {/* Mode tabs */}
      <div className="mt-8 border-b border-line">
        <nav aria-label="Explanation depth" className="-mb-px flex gap-1">
          {MODE_ORDER.map((mode) => {
            const solution = solutionsByMode.get(mode);
            const dotStyle = TAB_DOT_STYLES[solution?.status ?? "MISSING"];
            const isActive = mode === activeMode;
            return (
              <Link
                key={mode}
                href={`/documents/${question.documentId}/questions/${question.id}?mode=${mode}`}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                  isActive
                    ? "border-accent-600 text-ink-950"
                    : "border-transparent text-ink-500 hover:border-ink-200 hover:text-ink-800"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${dotStyle}`}
                  aria-hidden
                />
                {EXPLANATION_MODES[mode].label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Active mode panel */}
      <div className="mt-6">
        {activeSolution?.status === "COMPLETED" ? (
          <div className="space-y-5">
            {activeSolution.solutionMd && (
              <SolutionSection
                title="Solution"
                icon={BookOpen}
                body={activeSolution.solutionMd}
              />
            )}
            {activeSolution.keyConceptsMd && (
              <SolutionSection
                title="Key concepts"
                icon={Lightbulb}
                body={activeSolution.keyConceptsMd}
              />
            )}
            {activeSolution.commonMistakesMd && (
              <SolutionSection
                title="Common mistakes"
                icon={CircleAlert}
                body={activeSolution.commonMistakesMd}
              />
            )}
            {activeSolution.summaryMd && (
              <SolutionSection
                title="Summary"
                icon={ListChecks}
                body={activeSolution.summaryMd}
              />
            )}
            <p className="text-xs text-ink-400 italic">
              AI-generated study aid
              {activeSolution.model ? ` (${activeSolution.model})` : ""} —
              verify each step against your own reasoning.
            </p>
          </div>
        ) : activeSolution?.status === "GENERATING" ? (
          <div className="paper-card flex flex-col items-center px-6 py-14 text-center">
            <LoaderCircle
              className="h-9 w-9 animate-spin text-accent-600"
              aria-hidden
            />
            <h3 className="font-display mt-4 text-lg font-semibold text-ink-950">
              Writing the {EXPLANATION_MODES[activeMode].label.toLowerCase()}{" "}
              solution…
            </h3>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-500">
              The worked solution, key concepts, and common mistakes are being
              generated. This page updates automatically.
            </p>
          </div>
        ) : activeSolution?.status === "FAILED" ? (
          <div className="paper-card border-l-4 border-l-red-500 p-6">
            <h3 className="font-display text-lg font-semibold text-ink-950">
              This solution failed to generate
            </h3>
            <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink-700">
              {activeSolution.error ?? "An unknown error occurred."}
            </p>
            <form action={generateSolutionAction} className="mt-4">
              <input type="hidden" name="mode" value={activeMode} />
              <button
                type="submit"
                disabled={question.excluded}
                className="inline-flex items-center gap-2 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
                Retry {EXPLANATION_MODES[activeMode].label.toLowerCase()}{" "}
                solution
              </button>
            </form>
          </div>
        ) : (
          <div className="paper-card flex flex-col items-center px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-50 text-ink-500">
              <Sparkles className="h-6 w-6" aria-hidden />
            </span>
            <h3 className="font-display mt-4 text-lg font-semibold text-ink-950">
              No {EXPLANATION_MODES[activeMode].label.toLowerCase()} solution
              yet
            </h3>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-500">
              {EXPLANATION_MODES[activeMode].description}
            </p>
            <form action={generateSolutionAction} className="mt-5">
              <input type="hidden" name="mode" value={activeMode} />
              <button
                type="submit"
                disabled={question.excluded}
                className="inline-flex items-center gap-2 rounded-md bg-accent-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" aria-hidden />
                Generate {EXPLANATION_MODES[activeMode].label.toLowerCase()}{" "}
                solution
              </button>
            </form>
            {question.excluded && (
              <p className="mt-3 text-xs text-ink-500">
                This question is excluded — include it from the document review
                screen to generate solutions.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Prev / next */}
      <nav
        aria-label="Question navigation"
        className="mt-10 flex items-center justify-between gap-3 border-t border-line pt-5"
      >
        {prev ? (
          <Link
            href={`/documents/${question.documentId}/questions/${prev.id}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-ink-200 bg-white px-3.5 py-2 text-sm font-semibold text-ink-700 transition-colors hover:border-ink-300 hover:bg-ink-50"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Question {prev.number ?? prev.index + 1}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={`/documents/${question.documentId}/questions/${next.id}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-ink-200 bg-white px-3.5 py-2 text-sm font-semibold text-ink-700 transition-colors hover:border-ink-300 hover:bg-ink-50"
          >
            Question {next.number ?? next.index + 1}
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}
