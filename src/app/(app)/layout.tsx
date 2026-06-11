import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, NotebookPen } from "lucide-react";

import { auth } from "@/lib/auth";
import { logout } from "@/lib/actions/auth";

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/exports", label: "Exports" },
  { href: "/settings", label: "Settings" },
];

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const displayName = session.user.name ?? session.user.email ?? "Your account";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-ink-900 text-paper">
                <NotebookPen className="h-4.5 w-4.5" aria-hidden />
              </span>
              <span className="font-display text-lg font-semibold tracking-tight">
                Study Forge
              </span>
            </Link>
            <nav
              aria-label="Primary"
              className="hidden items-center gap-1 sm:flex"
            >
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-3 py-2 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-950"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span
              className="hidden max-w-48 truncate text-sm font-medium text-ink-600 md:inline"
              title={displayName}
            >
              {displayName}
            </span>
            <form action={logout}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md border border-ink-200 bg-white px-3 py-2 text-sm font-semibold text-ink-700 transition-colors hover:border-ink-300 hover:bg-ink-50"
              >
                <LogOut className="h-4 w-4" aria-hidden />
                Sign out
              </button>
            </form>
          </div>
        </div>

        {/* Mobile nav */}
        <nav
          aria-label="Primary (mobile)"
          className="flex items-center gap-1 border-t border-line px-4 py-2 sm:hidden"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-1.5 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-950"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-line bg-paper-soft">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 text-xs text-ink-500 sm:px-6">
          Solutions and notes are AI-generated study aids — always labeled, on
          screen and in every export.
        </div>
      </footer>
    </div>
  );
}
