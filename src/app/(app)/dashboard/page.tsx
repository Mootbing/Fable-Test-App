import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, FileText, FolderOpen } from "lucide-react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { StatusBadge } from "@/components/status-badge";
import { UploadDropzone } from "@/components/upload-dropzone";

export const metadata = { title: "Dashboard — Study Forge" };

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const documents = await db.document.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { questions: true } } },
  });

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-950">
        Dashboard
      </h1>
      <p className="mt-2 text-sm text-ink-600">
        Upload a problem-set PDF to extract its questions and generate worked
        solutions and study notes.
      </p>

      <div className="mt-6">
        <UploadDropzone />
      </div>

      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight text-ink-950">
            Your documents
          </h2>
          {documents.length > 0 && (
            <span className="text-sm text-ink-500">
              {documents.length} document{documents.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {documents.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-xl border-2 border-dashed border-ink-200 px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-50 text-ink-500">
              <FolderOpen className="h-6 w-6" aria-hidden />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink-800">
              No documents yet
            </p>
            <p className="mt-1 max-w-sm text-sm text-ink-500">
              Drop your first problem set above. Study Forge will read the PDF,
              find each question, and wait for your review before writing
              anything.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {documents.map((doc) => {
              const meta = [
                formatDate(doc.createdAt),
                doc.pageCount !== null
                  ? `${doc.pageCount} page${doc.pageCount === 1 ? "" : "s"}`
                  : null,
                formatBytes(doc.sizeBytes),
                `${doc._count.questions} question${doc._count.questions === 1 ? "" : "s"}`,
              ].filter(Boolean);

              return (
                <li key={doc.id}>
                  <Link
                    href={`/documents/${doc.id}`}
                    className="paper-card group flex items-center gap-4 px-5 py-4 transition-shadow hover:shadow-md"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-ink-50 text-ink-700">
                      <FileText className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink-900">
                        {doc.filename}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-500">
                        {meta.join(" · ")}
                      </p>
                    </div>
                    <StatusBadge status={doc.status} />
                    <ChevronRight
                      className="h-4.5 w-4.5 shrink-0 text-ink-300 transition-colors group-hover:text-ink-600"
                      aria-hidden
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
