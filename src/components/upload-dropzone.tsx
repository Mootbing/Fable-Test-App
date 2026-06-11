"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useDropzone, type FileRejection } from "react-dropzone";
import { CircleAlert, CloudUpload, FileText, LoaderCircle } from "lucide-react";

import { MAX_PDF_BYTES, MAX_PDF_PAGES } from "@/lib/types";

const MAX_PDF_MB = Math.round(MAX_PDF_BYTES / (1024 * 1024));

function rejectionMessage(rejections: FileRejection[]): string {
  const code = rejections[0]?.errors[0]?.code;
  switch (code) {
    case "file-too-large":
      return `That PDF is larger than the ${MAX_PDF_MB} MB limit. Try splitting it into smaller files.`;
    case "file-invalid-type":
      return "Only PDF files are supported.";
    case "too-many-files":
      return "Please upload one PDF at a time.";
    default:
      return "That file can't be uploaded. Please choose a single PDF.";
  }
}

export function UploadDropzone() {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onDrop = useCallback(
    async (accepted: File[], rejections: FileRejection[]) => {
      if (rejections.length > 0) {
        setError(rejectionMessage(rejections));
        return;
      }
      const file = accepted[0];
      if (!file) return;

      setError(null);
      setUploading(true);
      setUploadingName(file.name);

      try {
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          let message = "Upload failed. Please try again.";
          try {
            const data = (await res.json()) as { error?: string };
            if (data.error) message = data.error;
          } catch {
            // Non-JSON error body — keep the generic message.
          }
          setError(message);
          setUploading(false);
          setUploadingName(null);
          return;
        }

        const data = (await res.json()) as { documentId: string };
        // Keep the disabled state while the route transition happens.
        router.push(`/documents/${data.documentId}`);
      } catch {
        setError("Network error during upload. Check your connection and try again.");
        setUploading(false);
        setUploadingName(null);
      }
    },
    [router]
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject, open } =
    useDropzone({
      onDrop,
      accept: { "application/pdf": [".pdf"] },
      maxFiles: 1,
      multiple: false,
      maxSize: MAX_PDF_BYTES,
      disabled: uploading,
      noClick: true,
      noKeyboard: true,
    });

  return (
    <div>
      <div
        {...getRootProps()}
        className={`relative rounded-xl border-2 border-dashed bg-white px-6 py-10 text-center transition-colors ${
          isDragReject
            ? "border-red-400 bg-red-50"
            : isDragActive
              ? "border-accent-500 bg-accent-50"
              : "border-ink-200 hover:border-ink-300"
        } ${uploading ? "opacity-80" : ""}`}
      >
        <input {...getInputProps()} aria-label="Upload a PDF problem set" />

        {uploading ? (
          <div className="flex flex-col items-center gap-3">
            <LoaderCircle
              className="h-9 w-9 animate-spin text-accent-600"
              aria-hidden
            />
            <p className="text-sm font-semibold text-ink-800">
              Uploading{uploadingName ? ` "${uploadingName}"` : ""}…
            </p>
            <p className="text-xs text-ink-500">
              You&apos;ll be taken to the document as soon as it&apos;s stored.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-50 text-ink-700">
              <CloudUpload className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink-900">
                {isDragActive
                  ? "Drop your PDF to upload it"
                  : "Drag & drop a problem-set PDF here"}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                One PDF at a time · up to {MAX_PDF_MB} MB and {MAX_PDF_PAGES}{" "}
                pages · scanned pages are read with OCR
              </p>
            </div>
            <button
              type="button"
              onClick={open}
              className="mt-1 inline-flex items-center gap-2 rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
            >
              <FileText className="h-4 w-4" aria-hidden />
              Choose a PDF
            </button>
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}
