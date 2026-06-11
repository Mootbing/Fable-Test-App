import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ApiError } from "@/lib/types";

/**
 * GET /api/exports/[id] — status of a single export (polled by the UI while
 * the background job renders the file). Scoped to the authenticated owner.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json<ApiError>(
      { error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { id } = await params;

  const exportRecord = await db.export.findFirst({
    where: { id, userId: session.user.id },
    select: {
      id: true,
      status: true,
      format: true,
      blobUrl: true,
      filename: true,
      error: true,
      createdAt: true,
    },
  });

  if (!exportRecord) {
    return NextResponse.json<ApiError>(
      { error: "Export not found" },
      { status: 404 },
    );
  }

  return NextResponse.json(exportRecord);
}
