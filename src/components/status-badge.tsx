import type {
  DocumentStatus,
  ExportStatus,
  QuestionStatus,
  SolutionStatus,
} from "@prisma/client";

type AnyStatus = DocumentStatus | QuestionStatus | SolutionStatus | ExportStatus;

interface StatusStyle {
  label: string;
  pill: string;
  dot: string;
  /** Animated dot for in-flight states. */
  active?: boolean;
}

const STATUS_STYLES: Record<AnyStatus, StatusStyle> = {
  // DocumentStatus
  UPLOADED: {
    label: "Uploaded",
    pill: "bg-ink-100 text-ink-700",
    dot: "bg-ink-400",
    active: true,
  },
  EXTRACTING: {
    label: "Extracting",
    pill: "bg-amber-100 text-amber-800",
    dot: "bg-amber-500",
    active: true,
  },
  REVIEW: {
    label: "Ready to review",
    pill: "bg-accent-100 text-accent-700",
    dot: "bg-accent-500",
  },
  PROCESSING: {
    label: "Processing",
    pill: "bg-amber-100 text-amber-800",
    dot: "bg-amber-500",
    active: true,
  },
  COMPLETED: {
    label: "Completed",
    pill: "bg-emerald-100 text-emerald-800",
    dot: "bg-emerald-500",
  },
  FAILED: {
    label: "Failed",
    pill: "bg-red-100 text-red-800",
    dot: "bg-red-500",
  },
  // QuestionStatus (COMPLETED / FAILED / GENERATING shared above & below)
  EXTRACTED: {
    label: "Awaiting solution",
    pill: "bg-ink-100 text-ink-700",
    dot: "bg-ink-400",
  },
  GENERATING: {
    label: "Generating",
    pill: "bg-amber-100 text-amber-800",
    dot: "bg-amber-500",
    active: true,
  },
  // ExportStatus
  PENDING: {
    label: "Queued",
    pill: "bg-ink-100 text-ink-700",
    dot: "bg-ink-400",
    active: true,
  },
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: AnyStatus;
  /** Optional label override (e.g. "Exporting" instead of "Processing"). */
  label?: string;
  className?: string;
}) {
  const style = STATUS_STYLES[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${style.pill} ${className ?? ""}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dot} ${style.active ? "animate-blink" : ""}`}
        aria-hidden
      />
      {label ?? style.label}
    </span>
  );
}
