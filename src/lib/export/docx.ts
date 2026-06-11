import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  TextRun,
} from "docx";
import { EXPLANATION_MODES } from "@/lib/types";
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

/**
 * Pragmatic Markdown → DOCX conversion.
 *
 * KNOWN LIMITATION: DOCX has no native renderer for LaTeX, so math
 * expressions ($..$ and $$..$$) are preserved as literal LaTeX source in a
 * monospace run rather than typeset. A note paragraph stating this is
 * appended to the end of the document whenever math is present.
 */

const MONO_FONT = "Courier New";
const CODE_SHADE = "F2F2F5";
const MUTED_COLOR = "5A5A63";
const HALF_POINT = 2; // docx run sizes are in half-points

interface ConversionContext {
  /** Per-list numbering references so each ordered list restarts at 1. */
  numberingRefs: string[];
  /** Set when any inline/display math is encountered. */
  sawMath: boolean;
}

function newNumberingRef(ctx: ConversionContext): string {
  const ref = `ordered-list-${ctx.numberingRefs.length}`;
  ctx.numberingRefs.push(ref);
  return ref;
}

// ---------- Inline markdown tokenizer ----------

interface InlineRunOptions {
  bold?: boolean;
  italics?: boolean;
  mono?: boolean;
}

/**
 * Order matters: display math, inline math, code, bold, then italic, so
 * `**x**` is never half-consumed by the `*x*` pattern.
 */
const INLINE_TOKEN = new RegExp(
  [
    "\\$\\$[\\s\\S]+?\\$\\$", // display math (single line)
    "\\$[^$\\n]+\\$", // inline math
    "`[^`\\n]+`", // inline code
    "\\*\\*[^*\\n]+\\*\\*", // bold
    "__[^_\\n]+__", // bold (underscore)
    "\\*[^*\\n]+\\*", // italic
    "_[^_\\n]+_", // italic (underscore)
  ].join("|"),
);

function makeRun(
  text: string,
  base: InlineRunOptions,
  extra: InlineRunOptions = {},
): TextRun {
  const merged = { ...base, ...extra };
  return new TextRun({
    text,
    bold: merged.bold,
    italics: merged.italics,
    font: merged.mono ? MONO_FONT : undefined,
    shading: merged.mono
      ? { type: ShadingType.CLEAR, fill: CODE_SHADE }
      : undefined,
  });
}

/** Converts one line of inline markdown into styled TextRuns. */
function inlineRuns(
  text: string,
  ctx: ConversionContext,
  base: InlineRunOptions = {},
): TextRun[] {
  const runs: TextRun[] = [];
  let rest = text;

  while (rest.length > 0) {
    const match = INLINE_TOKEN.exec(rest);
    if (!match || match.index === undefined) {
      runs.push(makeRun(rest, base));
      break;
    }

    if (match.index > 0) {
      runs.push(makeRun(rest.slice(0, match.index), base));
    }

    const token = match[0];
    if (token.startsWith("$$") || token.startsWith("$")) {
      // LaTeX math: preserved verbatim (delimiters included) in monospace.
      ctx.sawMath = true;
      runs.push(makeRun(token, base, { mono: true }));
    } else if (token.startsWith("`")) {
      runs.push(makeRun(token.slice(1, -1), base, { mono: true }));
    } else if (token.startsWith("**") || token.startsWith("__")) {
      runs.push(makeRun(token.slice(2, -2), base, { bold: true }));
    } else {
      runs.push(makeRun(token.slice(1, -1), base, { italics: true }));
    }

    rest = rest.slice(match.index + token.length);
  }

  return runs;
}

// ---------- Block-level markdown conversion ----------

const HEADING_MAP: Record<
  number,
  (typeof HeadingLevel)[keyof typeof HeadingLevel]
> = {
  1: HeadingLevel.HEADING_3,
  2: HeadingLevel.HEADING_4,
  3: HeadingLevel.HEADING_5,
  4: HeadingLevel.HEADING_6,
  5: HeadingLevel.HEADING_6,
  6: HeadingLevel.HEADING_6,
};

function codeBlockParagraphs(lines: string[]): Paragraph[] {
  // An empty fence still emits one (blank) shaded line for visual continuity.
  const content = lines.length > 0 ? lines : [""];
  return content.map(
    (line) =>
      new Paragraph({
        children: [
          new TextRun({ text: line || " ", font: MONO_FONT, size: 9 * HALF_POINT }),
        ],
        shading: { type: ShadingType.CLEAR, fill: CODE_SHADE },
        spacing: { before: 0, after: 0 },
        indent: { left: 240 },
      }),
  );
}

/**
 * Converts a markdown body (question text, solution sections, …) into
 * docx paragraphs. Headings inside the body are mapped below the document's
 * own Question/Section headings to preserve hierarchy.
 */
function markdownToParagraphs(
  md: string,
  ctx: ConversionContext,
  options: { quote?: boolean } = {},
): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const lines = md.replace(/\r\n/g, "\n").split("\n");

  let inCodeFence = false;
  let inMathFence = false;
  let fenceLines: string[] = [];
  let currentNumberingRef: string | null = null;

  const baseRun: InlineRunOptions = options.quote ? { italics: true } : {};
  const quoteProps = options.quote
    ? {
        indent: { left: 360 },
        border: {
          left: { style: BorderStyle.SINGLE, size: 12, color: "B9B9C2", space: 8 },
        },
      }
    : {};

  const endNumberedList = () => {
    currentNumberingRef = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, "");

    // --- fenced code blocks ---
    if (/^\s*```/.test(line)) {
      if (inCodeFence) {
        paragraphs.push(...codeBlockParagraphs(fenceLines));
        fenceLines = [];
        inCodeFence = false;
      } else {
        endNumberedList();
        inCodeFence = true;
      }
      continue;
    }
    if (inCodeFence) {
      fenceLines.push(rawLine);
      continue;
    }

    // --- multi-line $$ display-math blocks: preserved as monospace LaTeX ---
    if (/^\s*\$\$\s*$/.test(line)) {
      ctx.sawMath = true;
      if (inMathFence) {
        paragraphs.push(...codeBlockParagraphs(["$$", ...fenceLines, "$$"]));
        fenceLines = [];
        inMathFence = false;
      } else {
        endNumberedList();
        inMathFence = true;
      }
      continue;
    }
    if (inMathFence) {
      fenceLines.push(rawLine);
      continue;
    }

    // --- blank line ---
    if (line.trim() === "") {
      endNumberedList();
      continue;
    }

    // --- headings ---
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line.trim());
    if (headingMatch) {
      endNumberedList();
      paragraphs.push(
        new Paragraph({
          heading: HEADING_MAP[headingMatch[1].length],
          children: inlineRuns(headingMatch[2], ctx, baseRun),
          spacing: { before: 160, after: 80 },
        }),
      );
      continue;
    }

    // --- horizontal rule ---
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      endNumberedList();
      paragraphs.push(
        new Paragraph({
          children: [],
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: "C9C9D1" },
          },
          spacing: { before: 120, after: 120 },
        }),
      );
      continue;
    }

    // --- bulleted list items ---
    const bulletMatch = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      endNumberedList();
      const level = Math.min(Math.floor(bulletMatch[1].length / 2), 2);
      paragraphs.push(
        new Paragraph({
          children: inlineRuns(bulletMatch[2], ctx, baseRun),
          bullet: { level },
          spacing: { before: 20, after: 20 },
        }),
      );
      continue;
    }

    // --- numbered list items (each contiguous list restarts at 1) ---
    const numberedMatch = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
    if (numberedMatch) {
      const level = Math.min(Math.floor(numberedMatch[1].length / 2), 2);
      if (!currentNumberingRef) {
        currentNumberingRef = newNumberingRef(ctx);
      }
      paragraphs.push(
        new Paragraph({
          children: inlineRuns(numberedMatch[2], ctx, baseRun),
          numbering: { reference: currentNumberingRef, level },
          spacing: { before: 20, after: 20 },
        }),
      );
      continue;
    }

    // --- blockquotes ---
    const quoteMatch = /^>\s?(.*)$/.exec(line.trim());
    if (quoteMatch) {
      endNumberedList();
      paragraphs.push(
        new Paragraph({
          children: inlineRuns(quoteMatch[1], ctx, { ...baseRun, italics: true }),
          indent: { left: 360 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 12, color: "B9B9C2", space: 8 },
          },
          spacing: { before: 40, after: 40 },
        }),
      );
      continue;
    }

    // --- plain paragraph ---
    endNumberedList();
    paragraphs.push(
      new Paragraph({
        children: inlineRuns(line.trim(), ctx, baseRun),
        spacing: { before: 60, after: 60 },
        ...quoteProps,
      }),
    );
  }

  // Unterminated fences: flush whatever accumulated.
  if (fenceLines.length > 0) {
    paragraphs.push(...codeBlockParagraphs(fenceLines));
  }

  return paragraphs;
}

// ---------- Document assembly ----------

/**
 * Builds the DOCX export: title page block, per-question sections mirroring
 * buildMarkdown, the mandatory AI-generated label as the final paragraph,
 * and the same label in the page footer so it appears on every page.
 */
export async function buildDocx(payload: ExportPayload): Promise<Buffer> {
  const { document, exportRecord } = payload;
  const mode = exportRecord.mode;
  const modeLabel = EXPLANATION_MODES[mode].label;
  const ctx: ConversionContext = { numberingRefs: [], sawMath: false };

  const children: Paragraph[] = [];

  // Title block.
  children.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: `${document.filename} — Study Notes` })],
      spacing: { after: 120 },
    }),
  );
  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated on ${formatGenerationDate()} · ${modeLabel} explanations`,
          italics: true,
          color: MUTED_COLOR,
        }),
      ],
      spacing: { after: 360 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 12, color: "1B1B1F" },
      },
    }),
  );

  // Per-question sections.
  for (const question of includedQuestions(payload)) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun({ text: `Question ${questionLabel(question)}` })],
        spacing: { before: 360, after: 120 },
      }),
    );

    const context = question.contextMd?.trim();
    if (context) {
      children.push(...markdownToParagraphs(context, ctx, { quote: true }));
    }

    children.push(...markdownToParagraphs(question.contentMd.trim(), ctx));

    const solution = findCompletedSolution(question, mode);
    if (!solution) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: MISSING_SOLUTION_TEXT,
              italics: true,
              color: "8A8A93",
            }),
          ],
          spacing: { before: 80, after: 80 },
        }),
      );
      continue;
    }

    for (const section of solutionSections(solution)) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [new TextRun({ text: section.title })],
          spacing: { before: 240, after: 80 },
        }),
      );
      children.push(...markdownToParagraphs(section.md.trim(), ctx));
    }
  }

  // Math limitation note (only when the document actually contains LaTeX).
  if (ctx.sawMath) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text:
              "Note: mathematical expressions in this document are preserved as " +
              "literal LaTeX source (e.g. $x^2$) because DOCX export does not " +
              "typeset math. For fully rendered math, use the PDF export.",
            italics: true,
            color: MUTED_COLOR,
            size: 9 * HALF_POINT,
          }),
        ],
        spacing: { before: 360, after: 120 },
      }),
    );
  }

  // Mandatory provenance label as the final paragraph.
  children.push(
    new Paragraph({
      children: [],
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "C9C9D1" } },
      spacing: { before: 240, after: 120 },
    }),
  );
  children.push(
    new Paragraph({
      children: [new TextRun({ text: AI_GENERATED_LABEL, color: MUTED_COLOR })],
      alignment: AlignmentType.CENTER,
    }),
  );

  const doc = new Document({
    creator: "Study Forge",
    title: `${document.filename} — Study Notes`,
    description: AI_GENERATED_LABEL,
    numbering: {
      config: ctx.numberingRefs.map((reference) => ({
        reference,
        levels: [0, 1, 2].map((level) => ({
          level,
          format: LevelFormat.DECIMAL,
          text: `%${level + 1}.`,
          alignment: AlignmentType.START,
          style: {
            paragraph: {
              indent: { left: 720 * (level + 1), hanging: 360 },
            },
          },
        })),
      })),
    },
    sections: [
      {
        footers: {
          // The label repeats on every page via the section footer.
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: AI_GENERATED_LABEL,
                    color: "737373",
                    size: 8 * HALF_POINT,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
