import type {
  Document,
  Question,
  Solution,
  Export,
  ExplanationMode,
} from "@prisma/client";

// ---------- Handwritten rendering ----------

export const HANDWRITING_FONTS = {
  caveat: { label: "Caveat", family: "Caveat", googleFont: "Caveat:wght@400;600" },
  kalam: { label: "Kalam", family: "Kalam", googleFont: "Kalam:wght@300;400;700" },
  "patrick-hand": { label: "Patrick Hand", family: "Patrick Hand", googleFont: "Patrick+Hand" },
  "shadows-into-light": { label: "Shadows Into Light", family: "Shadows Into Light", googleFont: "Shadows+Into+Light" },
  "indie-flower": { label: "Indie Flower", family: "Indie Flower", googleFont: "Indie+Flower" },
} as const;

export type HandwritingFont = keyof typeof HANDWRITING_FONTS;

export const PAPER_STYLES = {
  ruled: { label: "Ruled notebook" },
  grid: { label: "Grid / graph paper" },
  plain: { label: "Plain white" },
  cream: { label: "Cream legal pad" },
} as const;

export type PaperStyle = keyof typeof PAPER_STYLES;

export const INK_COLORS = {
  blue: { label: "Blue ballpoint", css: "#1a3a8f" },
  black: { label: "Black gel", css: "#1c1c1e" },
  "dark-gray": { label: "Graphite pencil", css: "#3d3d42" },
} as const;

export type InkColor = keyof typeof INK_COLORS;

export interface HandwritingStyle {
  font: HandwritingFont;
  paper: PaperStyle;
  ink: InkColor;
  size: "small" | "medium" | "large";
  jitter: boolean; // slight per-line rotation for a natural look
}

export const DEFAULT_HANDWRITING_STYLE: HandwritingStyle = {
  font: "caveat",
  paper: "ruled",
  ink: "blue",
  size: "medium",
  jitter: true,
};

// ---------- Explanation modes ----------

export const EXPLANATION_MODES: Record<
  ExplanationMode,
  { label: string; description: string }
> = {
  CONCISE: {
    label: "Concise",
    description: "Key steps and final answer with minimal prose.",
  },
  STANDARD: {
    label: "Standard",
    description: "Full worked solution with reasoning for each step.",
  },
  DETAILED: {
    label: "Detailed",
    description:
      "In-depth derivations, underlying theory, and alternative approaches.",
  },
};

// ---------- AI extraction output (structured output schema mirrors this) ----------

export interface ExtractedQuestion {
  number: string | null; // numbering as printed, e.g. "3(b)"
  contentMd: string; // markdown + LaTeX
  contextMd: string | null; // shared preamble / described diagram
  subject: string | null;
  pageStart: number | null;
  pageEnd: number | null;
}

export interface ExtractionResult {
  isScanned: boolean;
  pageCount: number;
  subjectHint: string | null;
  questions: ExtractedQuestion[];
}

export interface GeneratedSolution {
  solutionMd: string;
  keyConceptsMd: string;
  commonMistakesMd: string;
  summaryMd: string;
}

// ---------- API route contracts ----------

// POST /api/upload  (multipart form-data: file)
export interface UploadResponse {
  documentId: string;
}

// POST /api/exports  (JSON body)
export interface CreateExportRequest {
  documentId: string;
  format: "PDF" | "HANDWRITTEN_PDF" | "MARKDOWN" | "DOCX";
  mode: ExplanationMode;
  style?: HandwritingStyle; // only for HANDWRITTEN_PDF
}

export interface CreateExportResponse {
  exportId: string;
}

export interface ApiError {
  error: string;
}

// ---------- View models ----------

export type DocumentWithQuestions = Document & {
  questions: (Question & { solutions: Solution[] })[];
};

export type QuestionWithSolutions = Question & {
  solutions: Solution[];
  document: Document;
};

export type ExportWithDocument = Export & { document: Document | null };

// ---------- Limits ----------

// The Claude API caps the *total request* at 32 MB and PDFs are sent
// base64-encoded (4/3 inflation), so the raw file must stay well under
// 32 MB * 3/4 = 24 MB or extraction deterministically fails with HTTP 413.
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 100; // Claude API PDF limit
export const AI_MODEL = "claude-opus-4-8";
