import {
  DEFAULT_HANDWRITING_STYLE,
  EXPLANATION_MODES,
  HANDWRITING_FONTS,
  INK_COLORS,
  PAPER_STYLES,
  type HandwritingStyle,
  type PaperStyle,
} from "@/lib/types";
import {
  AI_GENERATED_LABEL,
  MISSING_SOLUTION_TEXT,
  formatGenerationDate,
} from "./markdown";
import {
  KATEX_CSS_URL,
  escapeHtml,
  renderQuestionBlocks,
  type RenderedQuestionBlock,
} from "./html";
import type { ExportPayload } from "./index";

/**
 * POLICY: handwritten-style rendering uses BUILT-IN Google Fonts only.
 * There is deliberately no user-handwriting-sample upload or handwriting
 * cloning anywhere in Study Forge, and every page carries a machine-set
 * "AI-generated study notes · Study Forge" label in a neutral sans font.
 */

const SIZE_CONFIG: Record<
  HandwritingStyle["size"],
  { fontPx: number; linePx: number }
> = {
  small: { fontPx: 16, linePx: 32 },
  medium: { fontPx: 19, linePx: 38 },
  large: { fontPx: 22, linePx: 44 },
};

/** Horizontal position of the red margin rule on ruled paper, in px. */
const RED_MARGIN_X = 88;

function paperCss(paper: PaperStyle, linePx: number): string {
  switch (paper) {
    case "ruled":
      return `
  background-color: #fdfdfc;
  background-image:
    linear-gradient(90deg, transparent ${RED_MARGIN_X - 1}px, rgba(214, 92, 92, 0.55) ${RED_MARGIN_X - 1}px, rgba(214, 92, 92, 0.55) ${RED_MARGIN_X + 1}px, transparent ${RED_MARGIN_X + 1}px),
    repeating-linear-gradient(to bottom, transparent 0, transparent ${linePx - 1}px, rgba(116, 153, 197, 0.45) ${linePx - 1}px, rgba(116, 153, 197, 0.45) ${linePx}px);`;
    case "grid":
      return `
  background-color: #ffffff;
  background-image:
    repeating-linear-gradient(0deg, rgba(122, 160, 199, 0.35) 0, rgba(122, 160, 199, 0.35) 1px, transparent 1px, transparent 5mm),
    repeating-linear-gradient(90deg, rgba(122, 160, 199, 0.35) 0, rgba(122, 160, 199, 0.35) 1px, transparent 1px, transparent 5mm);`;
    case "plain":
      return `
  background-color: #ffffff;`;
    case "cream":
      return `
  background-color: #fdf6e3;
  background-image:
    repeating-linear-gradient(to bottom, transparent 0, transparent ${linePx - 1}px, rgba(173, 156, 116, 0.38) ${linePx - 1}px, rgba(173, 156, 116, 0.38) ${linePx}px);`;
    default: {
      const unknown: never = paper;
      throw new Error(`Unknown paper style: ${String(unknown)}`);
    }
  }
}

function jitterCss(): string {
  return `
  .content p:nth-of-type(odd) { transform: rotate(-0.3deg); }
  .content p:nth-of-type(even) { transform: rotate(0.25deg); }
  .content p:nth-of-type(3n) { word-spacing: 0.07em; }
  .content p:nth-of-type(5n) { word-spacing: -0.05em; transform: rotate(0.15deg); }
  .content li:nth-of-type(odd) { transform: rotate(0.2deg); }
  .content li:nth-of-type(even) { transform: rotate(-0.18deg); word-spacing: 0.05em; }
  .content h2:nth-of-type(even) { transform: rotate(-0.2deg); }
  .content h3:nth-of-type(odd) { transform: rotate(0.2deg); }`;
}

function handwrittenQuestionHtml(block: RenderedQuestionBlock): string {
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

/**
 * Complete standalone HTML document styled as handwritten notes on paper.
 * Rendered full-bleed (PDF margins 0): the paper background covers the whole
 * sheet while the CSS @page margins below provide the content area, so the
 * rules/grid run edge to edge on every page.
 */
export async function buildHandwrittenHtml(
  payload: ExportPayload,
  style: HandwritingStyle,
): Promise<string> {
  // Defensive merge so a partially-formed style still renders sensibly.
  const resolved: HandwritingStyle = { ...DEFAULT_HANDWRITING_STYLE, ...style };

  const font = HANDWRITING_FONTS[resolved.font];
  const ink = INK_COLORS[resolved.ink];
  const paper = PAPER_STYLES[resolved.paper];
  const { fontPx, linePx } = SIZE_CONFIG[resolved.size];

  const { document, exportRecord } = payload;
  const modeLabel = EXPLANATION_MODES[exportRecord.mode].label;
  const title = `${document.filename} — Study Notes`;

  const blocks = await renderQuestionBlocks(payload);
  const questionsHtml = blocks.map(handwrittenQuestionHtml).join("\n");

  const fontHref = `https://fonts.googleapis.com/css2?family=${font.googleFont}&display=swap`;
  // Content area starts past the red margin rule on ruled paper.
  const leftPad = resolved.paper === "ruled" ? RED_MARGIN_X + 14 : 64;

  const css = `
  * { box-sizing: border-box; }
  @page {
    size: A4;
    margin: ${linePx * 2}px 52px ${linePx + 16}px ${leftPad}px;
  }
  html {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;${paperCss(resolved.paper, linePx)}
  }
  body {
    margin: 0;
    font-family: "${font.family}", "Comic Sans MS", cursive;
    font-size: ${fontPx}px;
    line-height: ${linePx}px;
    color: ${ink.css};
    background: transparent;
  }
  header.page-header {
    margin-bottom: ${linePx}px;
  }
  .doc-title {
    font-size: ${Math.round(fontPx * 1.7)}px;
    line-height: ${linePx * 2}px;
    font-weight: 600;
    text-decoration-line: underline;
    text-decoration-style: double;
    text-decoration-thickness: 2px;
    text-underline-offset: 6px;
  }
  .doc-meta {
    font-size: ${Math.round(fontPx * 0.95)}px;
    line-height: ${linePx}px;
    opacity: 0.85;
  }
  h2 {
    font-size: ${Math.round(fontPx * 1.4)}px;
    line-height: ${linePx}px;
    font-weight: 600;
    margin: ${linePx}px 0 0 0;
    text-decoration-line: underline;
    text-decoration-style: double;
    text-decoration-thickness: 1.5px;
    text-underline-offset: 5px;
    break-after: avoid;
  }
  h3 {
    font-size: ${Math.round(fontPx * 1.18)}px;
    line-height: ${linePx}px;
    font-weight: 600;
    margin: ${linePx}px 0 0 0;
    text-decoration-line: underline;
    text-decoration-style: wavy;
    text-decoration-thickness: 1.5px;
    text-underline-offset: 5px;
    break-after: avoid;
  }
  h1, h4, h5, h6 {
    font-size: ${Math.round(fontPx * 1.18)}px;
    line-height: ${linePx}px;
    font-weight: 600;
    margin: 0;
    text-decoration-line: underline;
    text-decoration-style: wavy;
    text-underline-offset: 5px;
  }
  p { margin: 0; }
  section.question { margin-bottom: ${linePx}px; }
  .context { opacity: 0.85; padding-left: 1.2em; }
  .missing { opacity: 0.7; }
  ul, ol { margin: 0; padding-left: 1.6em; }
  blockquote { margin: 0 0 0 1.2em; opacity: 0.85; }
  table { border-collapse: collapse; margin: ${Math.round(linePx / 2)}px 0; }
  th, td { border: 1.5px solid currentColor; padding: 0.15em 0.6em; text-align: left; }
  img { max-width: 100%; }
  hr { border: none; border-bottom: 2px dashed currentColor; opacity: 0.6; }
  /* Code and KaTeX math keep their own fonts — reads as careful printing. */
  code, pre {
    font-family: "Courier New", Courier, monospace;
    font-size: ${Math.round(fontPx * 0.78)}px;
  }
  pre {
    line-height: ${Math.round(linePx * 0.7)}px;
    white-space: pre-wrap;
    word-break: break-word;
    margin: 0;
    padding: 0.2em 0;
  }
  .katex { font-size: 1em; }
  .katex-display { margin: 0; overflow-x: hidden; }
  ${resolved.jitter ? jitterCss() : ""}
  /* Reserve a line at the bottom of the content area so the fixed label
     never collides with the last line of notes. */
  .content { padding-bottom: ${linePx}px; }
  /* Mandatory provenance label: machine-set neutral sans, never handwritten.
     bottom must be >= 0 — a negative offset pushes the label into the @page
     margin, where Chromium clips it on page 1 and drops it entirely from
     single-page documents (verified empirically). It must render on EVERY
     page of every export. */
  .ai-label {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    text-align: center;
    transform: none !important;
    pointer-events: none;
  }
  .ai-label span {
    display: inline-block;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9px;
    line-height: 1;
    letter-spacing: 0.06em;
    color: #5d5d66;
    background: rgba(255, 255, 255, 0.9);
    padding: 3px 12px;
    border-radius: 999px;
  }`;

  return `<!DOCTYPE html>
<html lang="en">
<!-- Paper: ${escapeHtml(paper.label)} · Ink: ${escapeHtml(ink.label)} · Font: ${escapeHtml(font.label)} (built-in) -->
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="${fontHref.replace(/&/g, "&amp;")}" />
<link rel="stylesheet" href="${KATEX_CSS_URL}" />
<style>${css}</style>
</head>
<body>
<header class="page-header">
  <div class="doc-title">${escapeHtml(title)}</div>
  <div class="doc-meta">${escapeHtml(formatGenerationDate())} · ${escapeHtml(modeLabel)} explanations</div>
</header>
<main class="content">
${questionsHtml}
</main>
<div class="ai-label"><span>${escapeHtml(AI_GENERATED_LABEL)}</span></div>
</body>
</html>`;
}
