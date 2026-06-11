import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { inngest } from "@/inngest/client";
import {
  HANDWRITING_FONTS,
  INK_COLORS,
  PAPER_STYLES,
  type ApiError,
  type CreateExportResponse,
  type HandwritingFont,
  type InkColor,
  type PaperStyle,
} from "@/lib/types";

/** Mirrors CreateExportRequest from "@/lib/types". */
const handwritingStyleSchema = z.object({
  font: z.enum(
    Object.keys(HANDWRITING_FONTS) as [HandwritingFont, ...HandwritingFont[]],
  ),
  paper: z.enum(Object.keys(PAPER_STYLES) as [PaperStyle, ...PaperStyle[]]),
  ink: z.enum(Object.keys(INK_COLORS) as [InkColor, ...InkColor[]]),
  size: z.enum(["small", "medium", "large"]),
  jitter: z.boolean(),
});

const createExportSchema = z.object({
  documentId: z.string().min(1),
  format: z.enum(["PDF", "HANDWRITTEN_PDF", "MARKDOWN", "DOCX"]),
  mode: z.enum(["CONCISE", "STANDARD", "DETAILED"]),
  style: handwritingStyleSchema.optional(),
});

/**
 * POST /api/exports — queue an export job for one of the caller's documents.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json<ApiError>(
      { error: "Unauthorized" },
      { status: 401 },
    );
  }
  const userId = session.user.id;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json<ApiError>(
      { error: "Request body must be valid JSON" },
      { status: 400 },
    );
  }

  const parsed = createExportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json<ApiError>(
      { error: `Invalid request: ${z.prettifyError(parsed.error)}` },
      { status: 400 },
    );
  }
  const { documentId, format, mode, style } = parsed.data;

  // Ownership check: the document must belong to the authenticated user.
  const document = await db.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true },
  });
  if (!document) {
    return NextResponse.json<ApiError>(
      { error: "Document not found" },
      { status: 404 },
    );
  }

  const exportRecord = await db.export.create({
    data: {
      userId,
      documentId,
      format,
      mode,
      status: "PENDING",
      styleConfig: style ?? Prisma.DbNull,
    },
  });

  await inngest.send({
    name: "export/requested",
    data: { exportId: exportRecord.id },
  });

  return NextResponse.json<CreateExportResponse>(
    { exportId: exportRecord.id },
    { status: 201 },
  );
}

/**
 * GET /api/exports — the caller's exports, newest first, with their document.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json<ApiError>(
      { error: "Unauthorized" },
      { status: 401 },
    );
  }

  const exports = await db.export.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: { document: true },
  });

  return NextResponse.json(exports);
}
