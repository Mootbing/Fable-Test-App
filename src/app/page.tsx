import Link from "next/link";
import {
  ArrowRight,
  CloudUpload,
  Download,
  FileText,
  Lightbulb,
  ListChecks,
  NotebookPen,
  ScanText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { auth } from "@/lib/auth";

const STEPS = [
  {
    title: "Upload a PDF",
    description:
      "Drop in a problem set — typed or scanned. Scanned pages are read with Claude vision OCR.",
    icon: CloudUpload,
  },
  {
    title: "Review extracted questions",
    description:
      "Each question is segmented automatically. Edit the text, fix the math, or exclude what you don't need.",
    icon: ListChecks,
  },
  {
    title: "Get worked solutions & notes",
    description:
      "Step-by-step solutions plus key concepts and common mistakes for every question, in the depth you choose.",
    icon: Sparkles,
  },
];

const FEATURES = [
  {
    title: "PDF & OCR upload",
    description:
      "Handles both digital PDFs and scanned handouts. Scanned pages are transcribed with Claude vision before extraction.",
    icon: ScanText,
  },
  {
    title: "Automatic question extraction",
    description:
      "Problem sets are split into individual questions with their shared context, original numbering, and LaTeX intact.",
    icon: ListChecks,
  },
  {
    title: "Three solution depths",
    description:
      "Choose concise key steps, a standard worked solution, or a detailed derivation with theory and alternative approaches.",
    icon: Sparkles,
  },
  {
    title: "Study notes per question",
    description:
      "Every solution comes with the key concepts it relies on and the common mistakes students make on that problem type.",
    icon: Lightbulb,
  },
  {
    title: "Four export formats",
    description:
      "Download finished notes as a print-ready PDF, a handwritten-style PDF, Markdown, or a Word document.",
    icon: Download,
  },
  {
    title: "Private account history",
    description:
      "Your uploads, questions, and solutions live in your own account. Delete a document and its file any time.",
    icon: ShieldCheck,
  },
];

const SAMPLE_LINES = [
  "Step 1 — Set the quadratic to zero:  x² − 5x + 6 = 0",
  "Step 2 — Factor the left-hand side:  (x − 2)(x − 3) = 0",
  "Step 3 — Solve each factor:  x = 2  or  x = 3",
  "Check:  2² − 5(2) + 6 = 0  ✓   3² − 5(3) + 6 = 0  ✓",
];

export default async function LandingPage() {
  const session = await auth();
  const isAuthed = Boolean(session?.user?.id);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-ink-900 text-paper">
              <NotebookPen className="h-4.5 w-4.5" aria-hidden />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight">
              Study Forge
            </span>
          </Link>
          <nav className="flex items-center gap-3">
            {isAuthed ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
              >
                Go to dashboard
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-md px-3 py-2 text-sm font-semibold text-ink-700 transition-colors hover:text-ink-950"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent-200 bg-accent-50 px-3 py-1 text-xs font-semibold tracking-wide text-accent-700 uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              AI study notes, honestly labeled
            </p>
            <h1 className="font-display text-4xl leading-tight font-semibold tracking-tight text-ink-950 sm:text-5xl">
              Turn problem sets into beautiful worked solutions.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-700">
              Upload a PDF, review the questions Study Forge finds, and get
              step-by-step solutions with key concepts and common mistakes —
              ready to export as PDF, handwritten-style PDF, Markdown, or DOCX.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {isAuthed ? (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 rounded-md bg-accent-600 px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-accent-700"
                >
                  Open your dashboard
                  <ArrowRight className="h-4.5 w-4.5" aria-hidden />
                </Link>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-2 rounded-md bg-accent-600 px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-accent-700"
                  >
                    Create a free account
                    <ArrowRight className="h-4.5 w-4.5" aria-hidden />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-md border border-ink-200 bg-white px-5 py-3 text-base font-semibold text-ink-800 transition-colors hover:border-ink-300 hover:bg-ink-50"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Sample notebook page */}
          <div className="paper-card relative overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="h-6 w-0.5 rounded-full bg-rule" aria-hidden />
                <h2 className="font-display text-base font-semibold text-ink-900">
                  Problem 3(b) — worked solution
                </h2>
              </div>
              <span className="rounded-full bg-ink-100 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-ink-700 uppercase">
                Sample output
              </span>
            </div>
            <div className="ruled-paper relative px-6 py-6 pl-14">
              <span
                className="absolute top-0 bottom-0 left-10 w-px bg-rule/50"
                aria-hidden
              />
              <p className="text-sm font-semibold text-ink-500">
                Solve x² − 5x + 6 = 0.
              </p>
              {SAMPLE_LINES.map((line) => (
                <p key={line} className="text-[15px] leading-[28px] text-ink-800">
                  {line}
                </p>
              ))}
              <p className="mt-2 text-xs leading-[28px] text-ink-400 italic">
                AI-generated study aid — verify each step yourself.
              </p>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-line bg-paper-soft">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-ink-950">
              How it works
            </h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <div key={step.title} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <span className="font-display flex h-10 w-10 items-center justify-center rounded-full bg-ink-900 text-base font-semibold text-paper">
                      {i + 1}
                    </span>
                    {i < STEPS.length - 1 && (
                      <span
                        className="mt-2 hidden flex-1 w-px bg-line md:block"
                        aria-hidden
                      />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <step.icon
                        className="h-4.5 w-4.5 text-accent-600"
                        aria-hidden
                      />
                      <h3 className="font-display text-lg font-semibold text-ink-900">
                        {step.title}
                      </h3>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink-600">
                      {step.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-ink-950">
            Everything between upload and exam day
          </h2>
          <p className="mt-3 max-w-2xl text-base text-ink-600">
            Study Forge keeps the whole pipeline in one place: extraction,
            review, solutions, notes, and export.
          </p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="paper-card p-6">
                <div className="flex items-center gap-3">
                  <span className="h-7 w-0.5 rounded-full bg-rule" aria-hidden />
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-ink-50 text-ink-700">
                    <feature.icon className="h-4.5 w-4.5" aria-hidden />
                  </span>
                  <h3 className="font-display text-base font-semibold text-ink-900">
                    {feature.title}
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-ink-600">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Honesty note */}
        <section className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
          <div className="paper-card border-l-4 border-l-accent-500 p-8">
            <div className="flex items-start gap-4">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent-50 text-accent-700">
                <ShieldCheck className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <h2 className="font-display text-xl font-semibold text-ink-950">
                  Built for learning, not for passing off work
                </h2>
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-700">
                  Everything Study Forge produces is an AI-generated study aid,
                  and it is always labeled as such — on screen and in every
                  export, including the handwritten-style PDF. AI can make
                  mistakes, so treat each solution as a guide to check your own
                  reasoning against, not as an answer key to copy. Use it to
                  understand the material; submit work that is yours.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-paper-soft">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-3 px-4 py-8 text-sm text-ink-500 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4" aria-hidden />
            <span className="font-display font-semibold text-ink-700">
              Study Forge
            </span>
          </div>
          <p>
            AI-generated study aids, always labeled. &copy; 2026 Study Forge.
          </p>
        </div>
      </footer>
    </div>
  );
}
