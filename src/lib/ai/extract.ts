import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { extractText, getDocumentProxy } from "unpdf";
import { anthropic } from "@/lib/ai/anthropic";
import { AI_MODEL, type ExtractionResult } from "@/lib/types";

/**
 * Below this average number of extractable characters per page we assume the
 * PDF is a scan (image-only) and rely on Claude's vision OCR for transcription.
 */
const SCANNED_CHARS_PER_PAGE_THRESHOLD = 200;

/**
 * Inspect a PDF locally (no AI call): page count + scanned-vs-digital heuristic.
 */
export async function analyzePdf(
  buffer: Buffer
): Promise<{ pageCount: number; isScanned: boolean }> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text } = await extractText(pdf, { mergePages: true });

  const extractableChars = text.replace(/\s+/g, " ").trim().length;
  const averageCharsPerPage =
    totalPages > 0 ? extractableChars / totalPages : 0;

  return {
    pageCount: totalPages,
    isScanned: averageCharsPerPage < SCANNED_CHARS_PER_PAGE_THRESHOLD,
  };
}

// ---------- Structured output schema (mirrors ExtractionResult exactly) ----------

const extractedQuestionSchema = z.object({
  number: z
    .union([z.string(), z.null()])
    .describe(
      'The question numbering exactly as printed in the document, e.g. "3", "3(b)", "Q7", "Exercise 2.1". Null if the question is unnumbered.'
    ),
  contentMd: z
    .string()
    .describe(
      "The full question body transcribed as GitHub-flavored markdown with LaTeX math ($...$ inline, $$...$$ display). Tables become markdown tables; figures become concise bracketed descriptions."
    ),
  contextMd: z
    .union([z.string(), z.null()])
    .describe(
      "Any shared passage, preamble, data table, or figure description that this question depends on, duplicated verbatim onto every dependent question. Null if the question is self-contained."
    ),
  subject: z
    .union([z.string(), z.null()])
    .describe(
      'The inferred academic subject for this specific question, lowercase, e.g. "physics", "calculus", "organic chemistry". Null if it cannot be inferred.'
    ),
  pageStart: z
    .union([z.number(), z.null()])
    .describe("1-based page number where this question begins."),
  pageEnd: z
    .union([z.number(), z.null()])
    .describe("1-based page number where this question ends."),
});

const extractionSchema = z.object({
  isScanned: z
    .boolean()
    .describe(
      "True if the document appears to be a scan/photograph that required visual OCR rather than embedded text."
    ),
  pageCount: z.number().describe("Total number of pages in the PDF."),
  subjectHint: z
    .union([z.string(), z.null()])
    .describe(
      'The overall subject of the document as a whole, lowercase, e.g. "physics". Null if mixed or unclear.'
    ),
  questions: z
    .array(extractedQuestionSchema)
    .describe("Every extracted question, in document order."),
});

// ---------- Prompts ----------

const SEGMENTATION_SYSTEM_PROMPT = `You are an expert at reading academic problem sets, exams, and homework PDFs and segmenting them into individual questions for a study assistant.

Your job: identify each distinct problem/question in the attached PDF and transcribe it faithfully.

Rules for segmentation:
- Identify every distinct problem or question. Skip cover pages, instructions to candidates, mark schemes, honor pledges, and answer keys — extract only the questions students are asked to solve.
- Preserve the original numbering verbatim in "number" exactly as printed (e.g. "3", "3(b)", "Q7", "Exercise 2.1"). Use null only when a question is genuinely unnumbered.
- Treat sub-parts such as 3(a), 3(b), 3(c) as separate questions when each is independently answerable. If sub-parts only make sense together (e.g. each step feeds the next and none stands alone), keep them as one question.
- When several questions or sub-questions depend on a shared passage, scenario, data set, or figure, put that shared material into "contextMd" and duplicate it onto EVERY dependent question, so each question is fully self-contained.
- Record "pageStart" and "pageEnd" (1-based) for each question.
- Infer "subject" per question (lowercase, e.g. "physics", "calculus", "microeconomics") and an overall "subjectHint" for the document.

Rules for transcription:
- Transcribe the full question body into "contentMd" as GitHub-flavored markdown.
- Write all mathematics as LaTeX: $...$ for inline math and $$...$$ for display math. Never approximate math with plain text when LaTeX is possible.
- Represent tables as GitHub markdown tables, preserving headers and all data values.
- For diagrams, figures, graphs, and photos, write a concise bracketed description inside contentMd at the position where the figure appears, e.g. "[Figure: free-body diagram of a block on a 30° incline with friction]". Capture every label, axis, and value a student would need to solve the problem.
- Transcribe faithfully: keep wording, units, given values, and answer-space hints (e.g. "[4 marks]") exactly as printed. Do not solve, simplify, paraphrase, or correct the questions.
- If the PDF is a scan or photograph, transcribe it via vision (OCR) with the same fidelity, reading carefully to avoid mis-recognized symbols, subscripts, and exponents.

Output must follow the provided JSON schema exactly.`;

function buildUserInstruction(opts: {
  pageStart?: number;
  pageEnd?: number;
  isScanned: boolean;
}): string {
  const parts: string[] = [];

  if (opts.pageStart != null || opts.pageEnd != null) {
    const start = opts.pageStart ?? 1;
    const end = opts.pageEnd ?? start;
    parts.push(
      `The full PDF is attached, but extract ONLY the questions that BEGIN on pages ${start} through ${end} (inclusive, 1-based). ` +
        `If a question begins within pages ${start}-${end} and continues onto a later page, include it in full. ` +
        `If a question began before page ${start}, skip it entirely — it is handled by another pass. ` +
        `You may read the surrounding pages for shared context (preambles, figures) that questions in this range depend on.`
    );
  } else {
    parts.push("Extract every question in the attached PDF problem set.");
  }

  if (opts.isScanned) {
    parts.push(
      "This PDF is a scanned document with little or no embedded text: transcribe it visually (OCR) with full fidelity, including all mathematics, tables, and figure contents."
    );
  } else {
    parts.push(
      "This PDF contains embedded digital text. Still verify the layout visually so multi-column pages, tables, and figures are segmented correctly."
    );
  }

  return parts.join("\n\n");
}

/**
 * Segment a PDF into individual questions using Claude with structured output.
 *
 * When opts.pageStart/pageEnd are provided, the same full PDF is attached but
 * Claude is instructed to extract only questions beginning on those pages —
 * callers chunk large documents into page ranges and concatenate the results.
 */
export async function extractQuestions(
  pdfBuffer: Buffer,
  opts: { pageStart?: number; pageEnd?: number; isScanned: boolean }
): Promise<{
  result: ExtractionResult;
  inputTokens: number;
  outputTokens: number;
}> {
  const base64 = pdfBuffer.toString("base64");
  const userInstruction = buildUserInstruction(opts);

  let response;
  try {
    response = await anthropic.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      system: SEGMENTATION_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "document",
              source: {
                type: "base64",
                media_type: "application/pdf",
                data: base64,
              },
            },
            { type: "text", text: userInstruction },
          ],
        },
      ],
      output_config: { format: zodOutputFormat(extractionSchema) },
    });
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      throw new Error(
        `Claude question extraction failed${error.status ? ` (HTTP ${error.status})` : ""}: ${error.message}`
      );
    }
    throw error;
  }

  const parsed = response.parsed_output;
  if (!parsed) {
    if (response.stop_reason === "max_tokens") {
      throw new Error(
        "This document is too dense to extract in one pass — the transcription exceeded the model's output limit. Try splitting the PDF into smaller files and uploading them separately."
      );
    }
    throw new Error(
      `Claude question extraction returned no parseable structured output (stop_reason: ${response.stop_reason})`
    );
  }

  return {
    result: parsed,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}
