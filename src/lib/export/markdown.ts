import type { ExplanationMode, Question, Solution } from "@prisma/client";
import { EXPLANATION_MODES } from "@/lib/types";
import type { ExportPayload } from "./index";

/**
 * Product requirement: every export must carry this visible label.
 * Do not remove or reword.
 */
export const AI_GENERATED_LABEL = "AI-generated study notes · Study Forge";

export const MISSING_SOLUTION_TEXT = "No solution generated yet.";

type QuestionWithSolutions = Question & { solutions: Solution[] };

/** Display label for a question: original numbering, else 1-based index. */
export function questionLabel(question: Question): string {
  const number = question.number?.trim();
  return number && number.length > 0 ? number : String(question.index + 1);
}

/** Questions to export: user-approved (not excluded), in document order. */
export function includedQuestions(
  payload: ExportPayload,
): QuestionWithSolutions[] {
  return payload.questions
    .filter((question) => !question.excluded)
    .sort((a, b) => a.index - b.index);
}

/** The COMPLETED solution for the requested explanation mode, if any. */
export function findCompletedSolution(
  question: QuestionWithSolutions,
  mode: ExplanationMode,
): Solution | null {
  return (
    question.solutions.find(
      (solution) => solution.mode === mode && solution.status === "COMPLETED",
    ) ?? null
  );
}

export function formatGenerationDate(date: Date = new Date()): string {
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function blockquote(md: string): string {
  return md
    .split("\n")
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n");
}

/** Named solution sections in render order. Empty sections are skipped. */
export function solutionSections(
  solution: Solution,
): { title: string; md: string }[] {
  const sections: { title: string; md: string | null }[] = [
    { title: "Solution", md: solution.solutionMd },
    { title: "Key concepts", md: solution.keyConceptsMd },
    { title: "Common mistakes", md: solution.commonMistakesMd },
    { title: "Summary", md: solution.summaryMd },
  ];
  return sections.filter(
    (section): section is { title: string; md: string } =>
      typeof section.md === "string" && section.md.trim().length > 0,
  );
}

/**
 * Builds the complete Markdown document for an export: title, generation
 * date, explanation-mode label, one section per question with its solution
 * material, and the mandatory AI-generated footer label.
 */
export function buildMarkdown(payload: ExportPayload): string {
  const { document, exportRecord } = payload;
  const mode = exportRecord.mode;
  const modeLabel = EXPLANATION_MODES[mode].label;

  const parts: string[] = [];
  parts.push(`# ${document.filename} — Study Notes`);
  parts.push(
    `_Generated on ${formatGenerationDate()} · ${modeLabel} explanations_`,
  );

  for (const question of includedQuestions(payload)) {
    parts.push(`## Question ${questionLabel(question)}`);

    const context = question.contextMd?.trim();
    if (context) {
      parts.push(blockquote(context));
    }

    parts.push(question.contentMd.trim());

    const solution = findCompletedSolution(question, mode);
    if (!solution) {
      parts.push(`_${MISSING_SOLUTION_TEXT}_`);
      continue;
    }

    for (const section of solutionSections(solution)) {
      parts.push(`### ${section.title}`);
      parts.push(section.md.trim());
    }
  }

  parts.push("---");
  parts.push(AI_GENERATED_LABEL);

  return parts.join("\n\n") + "\n";
}
