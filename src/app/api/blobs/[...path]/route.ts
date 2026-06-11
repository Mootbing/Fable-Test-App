import path from "path";
import { promises as fs } from "fs";
import { NextResponse } from "next/server";
import { isLocalStorage } from "@/lib/storage";

export const runtime = "nodejs";

const LOCAL_DIR = path.join(process.cwd(), ".local-blobs");

/**
 * GET /api/blobs/[...path] — serves files from .local-blobs/ in local dev
 * (no BLOB_READ_WRITE_TOKEN). In Vercel Blob mode this route 404s: files live
 * on Vercel's CDN instead.
 *
 * No auth check on purpose: this mirrors Vercel Blob's "public" access model,
 * where URLs are unguessable rather than guarded — the 32-hex random suffix
 * appended to every stored filename is the capability.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!isLocalStorage()) {
    return new NextResponse(null, { status: 404 });
  }

  // Next.js already percent-decodes catch-all route params, so each segment is
  // the literal pathname component storagePut wrote to disk. Decoding again here
  // would double-decode (e.g. a filename containing a literal "%" round-trips as
  // "%25" in the URL, which Next decodes back to "%"; a second decode corrupts
  // it), breaking the exact URL storagePut returned.
  const { path: segments } = await params;
  const pathname = segments.join("/");
  const target = path.resolve(LOCAL_DIR, pathname);
  if (!target.startsWith(LOCAL_DIR + path.sep)) {
    return new NextResponse(null, { status: 404 });
  }

  let buffer: Buffer;
  try {
    buffer = await fs.readFile(target);
  } catch {
    return new NextResponse(null, { status: 404 });
  }

  let contentType = "application/octet-stream";
  try {
    const meta = JSON.parse(await fs.readFile(`${target}.meta.json`, "utf8"));
    if (typeof meta.contentType === "string" && meta.contentType) {
      contentType = meta.contentType;
    }
  } catch {
    // Missing/corrupt sidecar — fall back to application/octet-stream.
  }

  const basename = path.basename(target);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(basename)}`,
      "Cache-Control": "private, max-age=0",
    },
  });
}
