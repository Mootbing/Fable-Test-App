"use client";

import { useState, useTransition } from "react";
import { Check, CircleAlert, LoaderCircle, Pencil, X } from "lucide-react";

import { Markdown } from "@/components/markdown";
import { setQuestionExcluded, updateQuestion } from "@/lib/actions/documents";

export interface ReviewQuestion {
  id: string;
  index: number;
  number: string | null;
  contentMd: string;
  contextMd: string | null;
  excluded: boolean;
}

export function QuestionReviewCard({ question }: { question: ReviewQuestion }) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(question.contentMd);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const [isToggling, startToggling] = useTransition();

  const label = question.number
    ? `Question ${question.number}`
    : `Question ${question.index + 1}`;

  function handleToggle() {
    setError(null);
    startToggling(async () => {
      const result = await setQuestionExcluded(question.id, !question.excluded);
      if (!result.ok) setError(result.error);
    });
  }

  function handleSave() {
    setError(null);
    startSaving(async () => {
      const result = await updateQuestion(question.id, draft);
      if (result.ok) {
        setIsEditing(false);
      } else {
        setError(result.error);
      }
    });
  }

  function handleStartEditing() {
    setDraft(question.contentMd);
    setError(null);
    setIsEditing(true);
  }

  function handleCancel() {
    setDraft(question.contentMd);
    setError(null);
    setIsEditing(false);
  }

  return (
    <article
      className={`paper-card transition-opacity ${question.excluded ? "opacity-55" : ""}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="h-5 w-0.5 rounded-full bg-rule" aria-hidden />
          <span className="font-display flex h-7 min-w-7 items-center justify-center rounded-md bg-ink-900 px-1.5 text-sm font-semibold text-paper">
            {question.index + 1}
          </span>
          <h3 className="font-display text-base font-semibold text-ink-900">
            {label}
          </h3>
          {question.excluded && (
            <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink-600 uppercase">
              Excluded
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {!isEditing && !question.excluded && (
            <button
              type="button"
              onClick={handleStartEditing}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Edit
            </button>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={!question.excluded}
            aria-label={`Include ${label} when generating solutions`}
            onClick={handleToggle}
            disabled={isToggling}
            className="group inline-flex items-center gap-2 disabled:opacity-60"
          >
            <span className="text-xs font-semibold tracking-wide text-ink-500 uppercase">
              {question.excluded ? "Excluded" : "Included"}
            </span>
            <span
              className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors ${
                question.excluded ? "bg-ink-200" : "bg-emerald-600"
              }`}
              aria-hidden
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  question.excluded ? "translate-x-1" : "translate-x-5"
                }`}
              />
            </span>
          </button>
        </div>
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

        {isEditing ? (
          <div>
            <label
              htmlFor={`question-editor-${question.id}`}
              className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-500 uppercase"
            >
              Question text (Markdown + LaTeX)
            </label>
            <textarea
              id={`question-editor-${question.id}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={Math.min(16, Math.max(6, draft.split("\n").length + 2))}
              disabled={isSaving}
              className="w-full rounded-md border border-ink-200 bg-white px-3 py-2 font-mono text-sm leading-relaxed text-ink-900 focus:border-ink-400 disabled:opacity-60"
            />
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || draft.trim().length === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-ink-900 px-3.5 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800 disabled:opacity-60"
              >
                {isSaving ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Check className="h-4 w-4" aria-hidden />
                )}
                Save changes
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-md border border-ink-200 bg-white px-3.5 py-2 text-sm font-semibold text-ink-700 transition-colors hover:bg-ink-50 disabled:opacity-60"
              >
                <X className="h-4 w-4" aria-hidden />
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <Markdown>{question.contentMd}</Markdown>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
