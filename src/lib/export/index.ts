import type { Document, Export, Question, Solution } from "@prisma/client";
import { z } from "zod";
import {
  DEFAULT_HANDWRITING_STYLE,
  HANDWRITING_FONTS,
  INK_COLORS,
  PAPER_STYLES,
  type HandwritingFont,
  type HandwritingStyle,
  type InkColor,
  type PaperStyle,
} from "@/lib/types";
import { buildMarkdown } from "./markdown";
import { buildStandardHtml } from "./html";
import { buildHandwrittenHtml } from "./handwritten";
import { buildDocx } from "./docx";
import { htmlToPdf } from "./pdf";

/**
 * Everything the renderers need, pre-fetched by the caller (the Inngest
 * export job). The caller is responsible for scoping the query to the
 * owning user before handing the data to this module.
 */
export type ExportPayload = {
  exportRecord: Export;
  document: Document;
  questions: (Question & { solutions: Solution[] })[];
};

/** Validates an untrusted `styleConfig` JSON blob against HandwritingStyle. */
const handwritingStyleSchema = z.object({
  font: z.enum(
    Object.keys(HANDWRITING_FONTS) as [HandwritingFont, ...HandwritingFont[]],
  ),
  paper: z.enum(Object.keys(PAPER_STYLES) as [PaperStyle, ...PaperStyle[]]),
  ink: z.enum(Object.keys(INK_COLORS) as [InkColor, ...InkColor[]]),
  size: z.enum(["small", "medium", "large"]),
  jitter: z.boolean(),
});

function resolveHandwritingStyle(styleConfig: unknown): HandwritingStyle {
  const parsed = handwritingStyleSchema.safeParse(styleConfig);
  return parsed.success ? parsed.data : DEFAULT_HANDWRITING_STYLE;
}

function slugifyFilename(filename: string): string {
  const slug = filename
    .replace(/\.[A-Za-z0-9]+$/, "") // drop the file extension
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip combining diacritics
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return slug || "document";
}

function exportFilename(payload: ExportPayload, extension: string): string {
  const slug = slugifyFilename(payload.document.filename);
  const mode = payload.exportRecord.mode.toLowerCase();
  return `${slug}-notes-${mode}${extension}`;
}

export interface RenderedExport {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

/**
 * Renders the export described by `payload.exportRecord` into a file buffer.
 * Dispatches on the requested format.
 */
export async function renderExport(
  payload: ExportPayload,
): Promise<RenderedExport> {
  const { exportRecord } = payload;

  switch (exportRecord.format) {
    case "MARKDOWN": {
      return {
        buffer: Buffer.from(buildMarkdown(payload), "utf8"),
        filename: exportFilename(payload, ".md"),
        contentType: "text/markdown",
      };
    }
    case "DOCX": {
      return {
        buffer: await buildDocx(payload),
        filename: exportFilename(payload, ".docx"),
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
    }
    case "PDF": {
      const html = await buildStandardHtml(payload);
      return {
        buffer: await htmlToPdf(html),
        filename: exportFilename(payload, ".pdf"),
        contentType: "application/pdf",
      };
    }
    case "HANDWRITTEN_PDF": {
      const style = resolveHandwritingStyle(exportRecord.styleConfig);
      const html = await buildHandwrittenHtml(payload, style);
      return {
        // Full bleed so the paper background covers the entire sheet; the
        // template's own @page padding provides the content margins.
        buffer: await htmlToPdf(html, { fullBleed: true }),
        filename: exportFilename(payload, ".pdf"),
        contentType: "application/pdf",
      };
    }
    default: {
      const unknown: never = exportRecord.format;
      throw new Error(`Unsupported export format: ${String(unknown)}`);
    }
  }
}
