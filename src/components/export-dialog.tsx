"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ExplanationMode } from "@prisma/client";
import {
  CircleAlert,
  Download,
  FileCode,
  FileText,
  FileType,
  Info,
  LoaderCircle,
  PenLine,
  X,
} from "lucide-react";

import {
  DEFAULT_HANDWRITING_STYLE,
  EXPLANATION_MODES,
  HANDWRITING_FONTS,
  INK_COLORS,
  PAPER_STYLES,
  type CreateExportRequest,
  type HandwritingFont,
  type HandwritingStyle,
  type InkColor,
  type PaperStyle,
} from "@/lib/types";

type ExportFormatValue = CreateExportRequest["format"];

const FORMATS: Array<{
  value: ExportFormatValue;
  label: string;
  description: string;
  icon: typeof FileText;
}> = [
  {
    value: "PDF",
    label: "PDF",
    description: "Print-ready typeset pages",
    icon: FileText,
  },
  {
    value: "HANDWRITTEN_PDF",
    label: "Handwritten-style PDF",
    description: "Notebook-page look",
    icon: PenLine,
  },
  {
    value: "MARKDOWN",
    label: "Markdown",
    description: ".md with LaTeX intact",
    icon: FileCode,
  },
  {
    value: "DOCX",
    label: "Word (DOCX)",
    description: "Editable document",
    icon: FileType,
  },
];

const SIZES: Array<HandwritingStyle["size"]> = ["small", "medium", "large"];
const ALL_MODES: ExplanationMode[] = ["CONCISE", "STANDARD", "DETAILED"];

const FONT_LINK_ID = "study-forge-handwriting-fonts";

function ensureHandwritingFontsLoaded() {
  if (document.getElementById(FONT_LINK_ID)) return;
  const families = Object.values(HANDWRITING_FONTS)
    .map((font) => `family=${font.googleFont}`)
    .join("&");
  const link = document.createElement("link");
  link.id = FONT_LINK_ID;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
  document.head.appendChild(link);
}

type Phase = "idle" | "submitting" | "polling" | "completed" | "failed";

interface ExportStatusResponse {
  id: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  blobUrl: string | null;
  filename: string | null;
  error: string | null;
}

export function ExportDialog({
  documentId,
  availableModes,
}: {
  documentId: string;
  /** Modes that have at least one COMPLETED solution for this document. */
  availableModes: ExplanationMode[];
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<ExportFormatValue>("PDF");
  const [mode, setMode] = useState<ExplanationMode>(
    availableModes.includes("STANDARD")
      ? "STANDARD"
      : (availableModes[0] ?? "STANDARD")
  );
  const [style, setStyle] = useState<HandwritingStyle>(
    DEFAULT_HANDWRITING_STYLE
  );
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blobUrl: string | null;
    filename: string | null;
  } | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    stopPolling();
    setOpen(false);
    setPhase("idle");
    setErrorMsg(null);
    setResult(null);
    triggerRef.current?.focus();
  }, [stopPolling]);

  // Stop polling if the component unmounts mid-export.
  useEffect(() => stopPolling, [stopPolling]);

  // Focus management + Escape + focus trap while open.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    panel?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === "Tab" && panel) {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => !el.hasAttribute("disabled"));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, close]);

  // Load the handwriting Google Fonts once, the first time they're needed.
  useEffect(() => {
    if (open && format === "HANDWRITTEN_PDF") {
      ensureHandwritingFontsLoaded();
    }
  }, [open, format]);

  function pollExport(exportId: string) {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/exports/${exportId}`);
        if (!res.ok) return; // transient — keep polling
        const data = (await res.json()) as ExportStatusResponse;
        if (data.status === "COMPLETED") {
          stopPolling();
          setResult({ blobUrl: data.blobUrl, filename: data.filename });
          setPhase("completed");
          if (data.blobUrl) window.open(data.blobUrl, "_blank");
        } else if (data.status === "FAILED") {
          stopPolling();
          setErrorMsg(data.error ?? "The export failed. Please try again.");
          setPhase("failed");
        }
      } catch {
        // Network blip — keep polling.
      }
    }, 2000);
  }

  async function handleSubmit() {
    if (availableModes.length === 0) return;
    setPhase("submitting");
    setErrorMsg(null);
    setResult(null);

    const body: CreateExportRequest = {
      documentId,
      format,
      mode,
      ...(format === "HANDWRITTEN_PDF" ? { style } : {}),
    };

    try {
      const res = await fetch("/api/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { exportId?: string; error?: string };
      if (!res.ok || !data.exportId) {
        setErrorMsg(data.error ?? "Couldn't start the export. Please try again.");
        setPhase("failed");
        return;
      }
      setPhase("polling");
      pollExport(data.exportId);
    } catch {
      setErrorMsg("Network error — check your connection and try again.");
      setPhase("failed");
    }
  }

  const busy = phase === "submitting" || phase === "polling";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
      >
        <Download className="h-4 w-4" aria-hidden />
        Export
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/40 p-4 sm:items-center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="paper-card max-h-[90vh] w-full max-w-2xl overflow-y-auto outline-none"
          >
            <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-white px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="h-5 w-0.5 rounded-full bg-rule" aria-hidden />
                <h2
                  id={titleId}
                  className="font-display text-lg font-semibold text-ink-950"
                >
                  Export study notes
                </h2>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close export dialog"
                className="rounded-md p-1.5 text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-900"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </header>

            <div className="space-y-6 px-6 py-5">
              {/* Format */}
              <fieldset>
                <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                  Format
                </legend>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {FORMATS.map((f) => {
                    const selected = format === f.value;
                    return (
                      <button
                        key={f.value}
                        type="button"
                        onClick={() => setFormat(f.value)}
                        disabled={busy}
                        aria-pressed={selected}
                        className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors disabled:opacity-60 ${
                          selected
                            ? "border-accent-500 bg-accent-50"
                            : "border-ink-200 bg-white hover:border-ink-300"
                        }`}
                      >
                        <f.icon
                          className={`h-5 w-5 ${selected ? "text-accent-600" : "text-ink-500"}`}
                          aria-hidden
                        />
                        <span className="text-sm leading-tight font-semibold text-ink-900">
                          {f.label}
                        </span>
                        <span className="text-xs leading-tight text-ink-500">
                          {f.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* Solution depth */}
              <fieldset>
                <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                  Solution depth
                </legend>
                {availableModes.length === 0 ? (
                  <p className="rounded-md border border-line bg-paper-soft px-3 py-2 text-sm text-ink-600">
                    No completed solutions yet — generate solutions first, then
                    come back to export.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {ALL_MODES.filter((m) => availableModes.includes(m)).map(
                      (m) => {
                        const selected = mode === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMode(m)}
                            disabled={busy}
                            aria-pressed={selected}
                            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                              selected
                                ? "border-ink-900 bg-ink-900 text-paper"
                                : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"
                            }`}
                          >
                            {EXPLANATION_MODES[m].label}
                          </button>
                        );
                      }
                    )}
                  </div>
                )}
              </fieldset>

              {/* Handwriting options */}
              {format === "HANDWRITTEN_PDF" && (
                <fieldset className="rounded-lg border border-line bg-paper-soft p-4">
                  <legend className="px-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                    Handwriting options
                  </legend>

                  <div className="space-y-4">
                    <div>
                      <p className="mb-1.5 text-xs font-semibold text-ink-600">
                        Handwriting font
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {(
                          Object.entries(HANDWRITING_FONTS) as Array<
                            [HandwritingFont, (typeof HANDWRITING_FONTS)[HandwritingFont]]
                          >
                        ).map(([key, font]) => {
                          const selected = style.font === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                setStyle((s) => ({ ...s, font: key }))
                              }
                              disabled={busy}
                              aria-pressed={selected}
                              className={`rounded-md border px-3 py-2 text-lg leading-snug transition-colors disabled:opacity-60 ${
                                selected
                                  ? "border-accent-500 bg-accent-50 text-ink-950"
                                  : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"
                              }`}
                              style={{ fontFamily: `"${font.family}", cursive` }}
                            >
                              {font.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-ink-600">
                          Paper
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            Object.entries(PAPER_STYLES) as Array<
                              [PaperStyle, { label: string }]
                            >
                          ).map(([key, paper]) => {
                            const selected = style.paper === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() =>
                                  setStyle((s) => ({ ...s, paper: key }))
                                }
                                disabled={busy}
                                aria-pressed={selected}
                                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                                  selected
                                    ? "border-ink-900 bg-ink-900 text-paper"
                                    : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"
                                }`}
                              >
                                {paper.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-ink-600">
                          Ink
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            Object.entries(INK_COLORS) as Array<
                              [InkColor, { label: string; css: string }]
                            >
                          ).map(([key, ink]) => {
                            const selected = style.ink === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() =>
                                  setStyle((s) => ({ ...s, ink: key }))
                                }
                                disabled={busy}
                                aria-pressed={selected}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                                  selected
                                    ? "border-ink-900 bg-white text-ink-900"
                                    : "border-ink-200 bg-white text-ink-600 hover:border-ink-300"
                                }`}
                              >
                                <span
                                  className="h-3 w-3 rounded-full"
                                  style={{ backgroundColor: ink.css }}
                                  aria-hidden
                                />
                                {ink.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-ink-600">
                          Writing size
                        </p>
                        <div className="inline-flex rounded-md border border-ink-200 bg-white p-0.5">
                          {SIZES.map((size) => {
                            const selected = style.size === size;
                            return (
                              <button
                                key={size}
                                type="button"
                                onClick={() => setStyle((s) => ({ ...s, size }))}
                                disabled={busy}
                                aria-pressed={selected}
                                className={`rounded px-3 py-1 text-xs font-semibold capitalize transition-colors disabled:opacity-60 ${
                                  selected
                                    ? "bg-ink-900 text-paper"
                                    : "text-ink-600 hover:text-ink-900"
                                }`}
                              >
                                {size}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-xs font-semibold text-ink-600">
                          Natural line jitter
                        </p>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={style.jitter}
                          onClick={() =>
                            setStyle((s) => ({ ...s, jitter: !s.jitter }))
                          }
                          disabled={busy}
                          className="inline-flex items-center gap-2 disabled:opacity-60"
                        >
                          <span
                            className={`relative inline-flex h-5.5 w-10 items-center rounded-full transition-colors ${
                              style.jitter ? "bg-emerald-600" : "bg-ink-200"
                            }`}
                            aria-hidden
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                style.jitter ? "translate-x-5" : "translate-x-1"
                              }`}
                            />
                          </span>
                          <span className="text-xs font-semibold text-ink-700">
                            {style.jitter ? "On" : "Off"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </fieldset>
              )}

              {/* Honesty note — always visible */}
              <p className="flex items-start gap-2 rounded-md border border-line bg-paper-soft px-3 py-2.5 text-xs leading-relaxed text-ink-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" aria-hidden />
                Handwritten-style output uses built-in fonts and is clearly
                labeled as AI-generated. Every export carries an
                &ldquo;AI-generated study aid&rdquo; notice.
              </p>

              {/* Result / error states */}
              {phase === "completed" && result && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3">
                  <p className="text-sm font-semibold text-emerald-900">
                    Your export is ready
                    {result.filename ? ` — ${result.filename}` : ""}.
                  </p>
                  {result.blobUrl && (
                    <a
                      href={result.blobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Download
                    </a>
                  )}
                </div>
              )}

              {phase === "failed" && errorMsg && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
                >
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {errorMsg}
                </p>
              )}
            </div>

            <footer className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-line bg-white px-6 py-4">
              <button
                type="button"
                onClick={close}
                className="rounded-md border border-ink-200 bg-white px-4 py-2 text-sm font-semibold text-ink-700 transition-colors hover:bg-ink-50"
              >
                {phase === "completed" ? "Done" : "Cancel"}
              </button>
              {phase !== "completed" && (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={busy || availableModes.length === 0}
                  className="inline-flex items-center gap-2 rounded-md bg-accent-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-700 disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                      {phase === "submitting"
                        ? "Requesting…"
                        : "Preparing your export…"}
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" aria-hidden />
                      {phase === "failed" ? "Try again" : "Create export"}
                    </>
                  )}
                </button>
              )}
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
