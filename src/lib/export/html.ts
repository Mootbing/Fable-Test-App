import { EXPLANATION_MODES } from "@/lib/types";
import { mdToHtml } from "./md-to-html";
import {
  AI_GENERATED_LABEL,
  MISSING_SOLUTION_TEXT,
  findCompletedSolution,
  formatGenerationDate,
  includedQuestions,
  questionLabel,
  solutionSections,
} from "./markdown";
import type { ExportPayload } from "./index";

export const KATEX_CSS_URL =
  "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface RenderedQuestionBlock {
  label: string;
  contextHtml: string | null;
  contentHtml: string;
  /** null when the question has no COMPLETED solution for the export mode */
  sections: { title: string; html: string }[] | null;
}

/**
 * Renders every included question's markdown to HTML fragments. Shared by
 * the standard and handwritten templates.
 */
export async function renderQuestionBlocks(
  payload: ExportPayload,
): Promise<RenderedQuestionBlock[]> {
  const mode = payload.exportRecord.mode;
  const blocks: RenderedQuestionBlock[] = [];

  for (const question of includedQuestions(payload)) {
    const context = question.contextMd?.trim();
    const contextHtml = context ? await mdToHtml(context) : null;
    const contentHtml = await mdToHtml(question.contentMd);

    const solution = findCompletedSolution(question, mode);
    let sections: { title: string; html: string }[] | null = null;
    if (solution) {
      sections = [];
      for (const section of solutionSections(solution)) {
        sections.push({ title: section.title, html: await mdToHtml(section.md) });
      }
    }

    blocks.push({
      label: questionLabel(question),
      contextHtml,
      contentHtml,
      sections,
    });
  }

  return blocks;
}

function questionBlockHtml(block: RenderedQuestionBlock): string {
  const pieces: string[] = [];
  pieces.push(`<section class="question">`);
  pieces.push(`<h2>Question ${escapeHtml(block.label)}</h2>`);
  if (block.contextHtml) {
    pieces.push(`<div class="context">${block.contextHtml}</div>`);
  }
  pieces.push(`<div class="question-body">${block.contentHtml}</div>`);
  if (!block.sections) {
    pieces.push(
      `<p class="missing"><em>${escapeHtml(MISSING_SOLUTION_TEXT)}</em></p>`,
    );
  } else {
    for (const section of block.sections) {
      pieces.push(`<h3>${escapeHtml(section.title)}</h3>`);
      pieces.push(`<div class="section-body">${section.html}</div>`);
    }
  }
  pieces.push(`</section>`);
  return pieces.join("\n");
}

const STANDARD_CSS = `
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    font-family: Georgia, "Times New Roman", Times, serif;
    font-size: 11.5pt;
    line-height: 1.55;
    color: #1b1b1f;
    margin: 0;
    padding: 0 0 3em 0;
  }
  header.doc-header { margin-bottom: 1.6em; }
  h1 {
    font-size: 21pt;
    line-height: 1.25;
    margin: 0 0 0.25em 0;
    letter-spacing: -0.01em;
  }
  .doc-meta {
    color: #5a5a63;
    font-size: 10pt;
    font-style: italic;
    margin: 0 0 0.4em 0;
    border-bottom: 2px solid #1b1b1f;
    padding-bottom: 1em;
  }
  section.question {
    border: 1px solid #d4d4da;
    border-radius: 6px;
    padding: 1.1em 1.4em 1.2em;
    margin: 0 0 1.4em 0;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  h2 {
    font-size: 14.5pt;
    margin: 0 0 0.6em 0;
    padding-bottom: 0.3em;
    border-bottom: 1px solid #d4d4da;
  }
  h3 {
    font-size: 12pt;
    margin: 1.1em 0 0.4em 0;
    color: #2f2f36;
    font-variant: small-caps;
    letter-spacing: 0.03em;
  }
  p { margin: 0.45em 0; }
  .context {
    border-left: 3px solid #b9b9c2;
    background: #f6f6f8;
    color: #3f3f47;
    padding: 0.5em 0.9em;
    margin: 0 0 0.8em 0;
    font-style: italic;
  }
  .missing { color: #8a8a93; }
  ul, ol { margin: 0.45em 0; padding-left: 1.6em; }
  li { margin: 0.2em 0; }
  blockquote {
    border-left: 3px solid #b9b9c2;
    margin: 0.6em 0;
    padding: 0.1em 0.9em;
    color: #3f3f47;
  }
  code {
    font-family: "Courier New", Courier, monospace;
    font-size: 0.92em;
    background: #f2f2f5;
    padding: 0.08em 0.3em;
    border-radius: 3px;
  }
  pre {
    background: #f2f2f5;
    border: 1px solid #e0e0e6;
    border-radius: 4px;
    padding: 0.7em 0.9em;
    overflow-x: hidden;
    white-space: pre-wrap;
    word-break: break-word;
    page-break-inside: avoid;
  }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; margin: 0.7em 0; width: 100%; }
  th, td { border: 1px solid #c9c9d1; padding: 0.35em 0.6em; text-align: left; }
  th { background: #f2f2f5; }
  img { max-width: 100%; }
  .katex-display { margin: 0.7em 0; overflow-x: hidden; }
  .ai-label {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    text-align: center;
    pointer-events: none;
  }
  .ai-label span {
    display: inline-block;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 7.5pt;
    letter-spacing: 0.05em;
    color: #6b6b74;
    background: rgba(255, 255, 255, 0.92);
    padding: 2px 12px;
    border-radius: 999px;
  }
`;

/**
 * Complete standalone HTML document optimized for Chromium print-to-PDF.
 * The fixed-position footer repeats on every printed page, carrying the
 * mandatory AI-generated label.
 */
export async function buildStandardHtml(
  payload: ExportPayload,
): Promise<string> {
  const { document, exportRecord } = payload;
  const modeLabel = EXPLANATION_MODES[exportRecord.mode].label;
  const title = `${document.filename} — Study Notes`;

  const blocks = await renderQuestionBlocks(payload);
  const questionsHtml = blocks.map(questionBlockHtml).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${KATEX_CSS_URL}" />
<style>${STANDARD_CSS}</style>
</head>
<body>
<header class="doc-header">
  <h1>${escapeHtml(title)}</h1>
  <p class="doc-meta">Generated on ${escapeHtml(formatGenerationDate())} · ${escapeHtml(modeLabel)} explanations</p>
</header>
<main>
${questionsHtml}
</main>
<div class="ai-label"><span>${escapeHtml(AI_GENERATED_LABEL)}</span></div>
</body>
</html>`;
}
