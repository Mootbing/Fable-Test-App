import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { inngest } from "@/inngest/client";
import { storagePut } from "@/lib/storage";
import {
  MAX_PDF_BYTES,
  type ApiError,
  type UploadResponse,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

function sanitizeFilename(name: string): string {
  // Strip any path components, then keep a conservative character set.
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_.]+|[_.]+$/g, "");
  if (!cleaned) return "document.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json(
      { error: "You must be signed in to upload a document." } satisfies ApiError,
      { status: 401 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body. Expected multipart form data with a \"file\" field." } satisfies ApiError,
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "No file provided. Attach a PDF as the \"file\" form field." } satisfies ApiError,
      { status: 400 }
    );
  }

  const isPdf =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) {
    return NextResponse.json(
      { error: "Only PDF files are supported. Please upload a .pdf file." } satisfies ApiError,
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      { error: "The uploaded file is empty." } satisfies ApiError,
      { status: 400 }
    );
  }

  if (file.size > MAX_PDF_BYTES) {
    const maxMb = Math.floor(MAX_PDF_BYTES / (1024 * 1024));
    return NextResponse.json(
      {
        error: `This file is ${(file.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the ${maxMb} MB limit. Please upload a smaller PDF.`,
      } satisfies ApiError,
      { status: 400 }
    );
  }

  // MIME type and extension are client-controlled — verify the PDF magic
  // bytes before storing anything. (pdf.js tolerates a little leading junk,
  // so scan the first 1 KB for the "%PDF-" header rather than offset 0 only.)
  const head = Buffer.from(await file.slice(0, 1024).arrayBuffer());
  if (!head.includes("%PDF-")) {
    return NextResponse.json(
      { error: "This file is not a valid PDF. Please upload a real .pdf file." } satisfies ApiError,
      { status: 400 }
    );
  }

  try {
    const sanitizedFilename = sanitizeFilename(file.name);

    const blob = await storagePut(
      "documents/" + userId + "/" + sanitizedFilename,
      file,
      { contentType: "application/pdf" }
    );

    const document = await db.document.create({
      data: {
        userId,
        filename: file.name,
        blobUrl: blob.url,
        blobPathname: blob.pathname,
        sizeBytes: file.size,
      },
    });

    await inngest.send({
      name: "document/uploaded",
      data: { documentId: document.id },
    });

    return NextResponse.json(
      { documentId: document.id } satisfies UploadResponse,
      { status: 201 }
    );
  } catch (error) {
    console.error("Upload failed:", error);
    return NextResponse.json(
      { error: "Failed to store the uploaded document. Please try again." } satisfies ApiError,
      { status: 500 }
    );
  }
}
