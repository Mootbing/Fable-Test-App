import { redirect } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logout } from "@/lib/actions/auth";

export const metadata = { title: "Settings — Study Forge" };

const USAGE_KINDS: Array<{ kind: string; label: string }> = [
  { kind: "extraction", label: "Question extraction runs" },
  { kind: "solution", label: "Solutions generated" },
  { kind: "export", label: "Exports created" },
];

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTokens(value: number | null): string {
  return (value ?? 0).toLocaleString("en-US");
}

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [user, usage] = await Promise.all([
    db.user.findUnique({
      where: { id: session.user.id },
      select: { name: true, email: true, createdAt: true },
    }),
    db.usageEvent.groupBy({
      by: ["kind"],
      where: { userId: session.user.id },
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true },
    }),
  ]);

  if (!user) redirect("/login");

  const usageByKind = new Map(usage.map((row) => [row.kind, row]));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-950">
        Settings
      </h1>
      <p className="mt-2 text-sm text-ink-600">
        Your account, your usage, and how your data is handled.
      </p>

      {/* Account */}
      <section className="paper-card mt-8">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="h-5 w-0.5 rounded-full bg-rule" aria-hidden />
          <h2 className="font-display text-base font-semibold text-ink-900">
            Account
          </h2>
        </header>
        <dl className="divide-y divide-line px-5">
          <div className="grid gap-1 py-3.5 sm:grid-cols-3">
            <dt className="text-sm font-semibold text-ink-500">Name</dt>
            <dd className="text-sm text-ink-900 sm:col-span-2">
              {user.name ?? "—"}
            </dd>
          </div>
          <div className="grid gap-1 py-3.5 sm:grid-cols-3">
            <dt className="text-sm font-semibold text-ink-500">Email</dt>
            <dd className="text-sm text-ink-900 sm:col-span-2">{user.email}</dd>
          </div>
          <div className="grid gap-1 py-3.5 sm:grid-cols-3">
            <dt className="text-sm font-semibold text-ink-500">Member since</dt>
            <dd className="text-sm text-ink-900 sm:col-span-2">
              {formatDate(user.createdAt)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Usage */}
      <section className="paper-card mt-6">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="h-5 w-0.5 rounded-full bg-rule" aria-hidden />
          <h2 className="font-display text-base font-semibold text-ink-900">
            Usage
          </h2>
        </header>
        <div className="overflow-x-auto px-5 py-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="py-2.5 pr-3 font-semibold text-ink-500">
                  Activity
                </th>
                <th className="py-2.5 pr-3 text-right font-semibold text-ink-500">
                  Events
                </th>
                <th className="py-2.5 pr-3 text-right font-semibold text-ink-500">
                  Input tokens
                </th>
                <th className="py-2.5 text-right font-semibold text-ink-500">
                  Output tokens
                </th>
              </tr>
            </thead>
            <tbody>
              {USAGE_KINDS.map(({ kind, label }) => {
                const row = usageByKind.get(kind);
                return (
                  <tr key={kind} className="border-b border-line last:border-0">
                    <td className="py-2.5 pr-3 font-medium text-ink-900">
                      {label}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-ink-700 tabular-nums">
                      {(row?._count._all ?? 0).toLocaleString("en-US")}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-ink-700 tabular-nums">
                      {formatTokens(row?._sum.inputTokens ?? null)}
                    </td>
                    <td className="py-2.5 text-right text-ink-700 tabular-nums">
                      {formatTokens(row?._sum.outputTokens ?? null)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Data note */}
      <section className="paper-card mt-6 border-l-4 border-l-accent-500 p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-50 text-accent-700">
            <ShieldCheck className="h-4.5 w-4.5" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-base font-semibold text-ink-950">
              Your data
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
              Uploaded PDFs and generated exports are stored in blob storage at
              unlisted URLs with unguessable random suffixes — they are linked
              only from your account, but anyone who obtains a file&apos;s exact
              URL can download it, so treat download links like the files
              themselves. Deleting a document removes the stored file and its
              exports along with every extracted question, solution, and note
              derived from it — you can do that anytime from the document page.
              Everything Study Forge generates is an AI study aid and is
              labeled as such in the app and in every export.
            </p>
          </div>
        </div>
      </section>

      {/* Sign out */}
      <div className="mt-8">
        <form action={logout}>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-md border border-ink-200 bg-white px-4 py-2 text-sm font-semibold text-ink-700 transition-colors hover:border-ink-300 hover:bg-ink-50"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
