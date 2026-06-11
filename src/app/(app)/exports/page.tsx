import Link from "next/link";
import { redirect } from "next/navigation";
import type { ExportFormat } from "@prisma/client";
import {
  CircleAlert,
  Download,
  FileCode,
  FileText,
  FileType,
  PackageOpen,
  PenLine,
} from "lucide-react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPLANATION_MODES } from "@/lib/types";
import { Poller } from "@/components/poller";
import { StatusBadge } from "@/components/status-badge";

export const metadata = { title: "Exports — Study Forge" };

const FORMAT_META: Record<
  ExportFormat,
  { label: string; icon: typeof FileText }
> = {
  PDF: { label: "PDF", icon: FileText },
  HANDWRITTEN_PDF: { label: "Handwritten PDF", icon: PenLine },
  MARKDOWN: { label: "Markdown", icon: FileCode },
  DOCX: { label: "Word (DOCX)", icon: FileType },
};

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default async function ExportsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const exports = await db.export.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: { document: { select: { id: true, filename: true } } },
  });

  const anyActive = exports.some(
    (e) => e.status === "PENDING" || e.status === "PROCESSING"
  );

  return (
    <div>
      {anyActive && <Poller />}

      <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-950">
        Exports
      </h1>
      <p className="mt-2 text-sm text-ink-600">
        Every file you&apos;ve exported — print-ready PDFs, handwritten-style
        pages, Markdown, and Word documents. All exports are labeled as
        AI-generated study aids.
      </p>

      {exports.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-xl border-2 border-dashed border-ink-200 px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-50 text-ink-500">
            <PackageOpen className="h-6 w-6" aria-hidden />
          </span>
          <p className="mt-4 text-sm font-semibold text-ink-800">
            No exports yet
          </p>
          <p className="mt-1 max-w-sm text-sm text-ink-500">
            Open a completed document and use its Export button to create your
            first file.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-flex items-center rounded-md bg-ink-900 px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
          >
            Go to dashboard
          </Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {exports.map((exp) => {
            const meta = FORMAT_META[exp.format];
            return (
              <li
                key={exp.id}
                className="paper-card flex flex-wrap items-center gap-4 px-5 py-4"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-ink-50 text-ink-700">
                  <meta.icon className="h-5 w-5" aria-hidden />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink-900">
                    {meta.label}
                    <span className="font-normal text-ink-500">
                      {" "}
                      · {EXPLANATION_MODES[exp.mode].label} depth
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-ink-500">
                    {exp.document ? (
                      <Link
                        href={`/documents/${exp.document.id}`}
                        className="underline decoration-ink-300 underline-offset-2 transition-colors hover:text-ink-800"
                      >
                        {exp.document.filename}
                      </Link>
                    ) : (
                      <span className="italic">Source document deleted</span>
                    )}
                    {" · "}
                    {formatDate(exp.createdAt)}
                    {exp.filename ? ` · ${exp.filename}` : ""}
                  </p>
                  {exp.status === "FAILED" && exp.error && (
                    <p
                      className="mt-1 flex items-start gap-1.5 text-xs text-red-700"
                      title={exp.error}
                    >
                      <CircleAlert
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden
                      />
                      <span className="line-clamp-2">{exp.error}</span>
                    </p>
                  )}
                </div>

                <StatusBadge status={exp.status} />

                {exp.status === "COMPLETED" && exp.blobUrl && (
                  <a
                    href={exp.blobUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md bg-ink-900 px-3.5 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-800"
                  >
                    <Download className="h-4 w-4" aria-hidden />
                    Download
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
