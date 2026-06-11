import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Lightweight polling endpoint for document progress.
 *
 * GET /api/documents/{id}/status ->
 *   { status, questionCounts: { total, completed, generating, failed } }
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const document = await db.document.findFirst({
    where: { id, userId: session.user.id },
    select: {
      status: true,
      questions: { select: { status: true } },
    },
  });

  if (!document) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const questionCounts = {
    total: document.questions.length,
    completed: document.questions.filter((q) => q.status === "COMPLETED")
      .length,
    generating: document.questions.filter((q) => q.status === "GENERATING")
      .length,
    failed: document.questions.filter((q) => q.status === "FAILED").length,
  };

  return NextResponse.json({ status: document.status, questionCounts });
}
