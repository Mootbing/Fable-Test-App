export default function DashboardLoading() {
  return (
    <div className="animate-pulse" aria-busy aria-label="Loading dashboard">
      {/* Heading */}
      <div className="h-8 w-44 rounded-md bg-ink-100" />
      <div className="mt-3 h-4 w-80 max-w-full rounded bg-ink-100" />

      {/* Dropzone */}
      <div className="mt-6 flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-ink-200 bg-white px-6 py-10">
        <div className="h-12 w-12 rounded-full bg-ink-100" />
        <div className="h-4 w-64 max-w-full rounded bg-ink-100" />
        <div className="h-3 w-80 max-w-full rounded bg-ink-100" />
        <div className="mt-1 h-9 w-32 rounded-md bg-ink-100" />
      </div>

      {/* Documents heading */}
      <div className="mt-10 h-6 w-40 rounded bg-ink-100" />

      {/* Document rows */}
      <div className="mt-4 space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="paper-card flex items-center gap-4 px-5 py-4"
          >
            <div className="h-10 w-10 shrink-0 rounded-md bg-ink-100" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-1/2 rounded bg-ink-100" />
              <div className="h-3 w-1/3 rounded bg-ink-100" />
            </div>
            <div className="h-5 w-24 rounded-full bg-ink-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
