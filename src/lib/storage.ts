// Server-only storage adapter: Vercel Blob when BLOB_READ_WRITE_TOKEN is set
// (production), local-disk fallback under .local-blobs/ otherwise (local dev,
// served by /api/blobs/[...path]). Keeps the app fully usable offline.
import path from "path";
import crypto from "crypto";
import { promises as fs } from "fs";
import { put, del } from "@vercel/blob";

const useVercelBlob = !!process.env.BLOB_READ_WRITE_TOKEN;

const LOCAL_DIR = path.join(process.cwd(), ".local-blobs");

/** True when files are stored on local disk (no BLOB_READ_WRITE_TOKEN). */
export function isLocalStorage(): boolean {
  return !useVercelBlob;
}

function baseUrl(): string {
  return process.env.AUTH_URL?.replace(/\/$/, "") || "http://localhost:3000";
}

/**
 * Resolve a (decoded) blob pathname under LOCAL_DIR, rejecting anything that
 * escapes it (defense against traversal in pathname segments).
 */
function resolveLocalPath(pathname: string): string {
  const target = path.resolve(LOCAL_DIR, pathname);
  if (!target.startsWith(LOCAL_DIR + path.sep)) {
    throw new Error(`storage: refusing path outside local blob dir: ${pathname}`);
  }
  return target;
}

/** Replicate Vercel Blob's addRandomSuffix: "-<32 hex>" before the extension. */
function withRandomSuffix(pathname: string): string {
  const dir = path.posix.dirname(pathname);
  const base = path.posix.basename(pathname);
  const ext = path.posix.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  const suffixed = `${stem}-${crypto.randomBytes(16).toString("hex")}${ext}`;
  return dir === "." ? suffixed : `${dir}/${suffixed}`;
}

export async function storagePut(
  pathname: string,
  body: Buffer | File | Blob,
  opts: { contentType: string }
): Promise<{ url: string; pathname: string }> {
  if (useVercelBlob) {
    try {
      const blob = await put(pathname, body, {
        access: "public",
        addRandomSuffix: true,
        contentType: opts.contentType,
      });
      return { url: blob.url, pathname: blob.pathname };
    } catch (error) {
      throw new Error(
        `storage: failed to upload "${pathname}" to Vercel Blob: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  try {
    const buffer = Buffer.isBuffer(body)
      ? body
      : Buffer.from(await body.arrayBuffer());

    const suffixedPathname = withRandomSuffix(pathname);
    const target = resolveLocalPath(suffixedPathname);

    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buffer);
    // Sidecar holds the content type so /api/blobs can serve it correctly.
    await fs.writeFile(
      `${target}.meta.json`,
      JSON.stringify({ contentType: opts.contentType })
    );

    const url =
      baseUrl() +
      "/api/blobs/" +
      suffixedPathname.split("/").map(encodeURIComponent).join("/");
    return { url, pathname: suffixedPathname };
  } catch (error) {
    throw new Error(
      `storage: failed to write "${pathname}" to local blob storage: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export async function storageDelete(url: string): Promise<void> {
  if (useVercelBlob) {
    try {
      await del(url);
    } catch (error) {
      throw new Error(
        `storage: failed to delete "${url}" from Vercel Blob: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return;
  }

  try {
    const { pathname } = new URL(url);
    const marker = "/api/blobs/";
    const index = pathname.indexOf(marker);
    if (index === -1) {
      throw new Error(`not a local blob URL (missing ${marker})`);
    }
    const blobPathname = pathname
      .slice(index + marker.length)
      .split("/")
      .map(decodeURIComponent)
      .join("/");
    const target = resolveLocalPath(blobPathname);

    for (const file of [target, `${target}.meta.json`]) {
      try {
        await fs.unlink(file);
      } catch (error) {
        // Already gone is fine; anything else is a real failure.
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  } catch (error) {
    throw new Error(
      `storage: failed to delete "${url}" from local blob storage: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}
