"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Invisible client component that re-fetches the current server-rendered
 * route on an interval. Used on extracting/processing states: the parent
 * server component simply stops rendering <Poller /> once the work is done,
 * which unmounts the interval.
 */
export function Poller({ intervalMs = 2500 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const id = setInterval(() => {
      // Skip refreshes while the tab is hidden; catch up on return.
      if (typeof document === "undefined" || !document.hidden) {
        router.refresh();
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);

  return null;
}
