export default function DocumentLoading() {
  return (
    <div className="animate-pulse" aria-busy aria-label="Loading document">
      {/* Breadcrumb */}
      <div className="h-4 w-24 rounded bg-ink-100" />

      {/* Title + meta */}
      <div className="mt-5 h-8 w-2/3 max-w-md rounded-md bg-ink-100" />
      <div className="mt-3 flex items-center gap-3">
        <div className="h-5 w-28 rounded-full bg-ink-100" />
        <div className="h-4 w-56 max-w-full rounded bg-ink-100" />
      </div>

      {/* Question cards */}
      <div className="mt-8 space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="paper-card">
            <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
              <div className="h-5 w-0.5 rounded-full bg-ink-100" />
              <div className="h-7 w-7 rounded-md bg-ink-100" />
              <div className="h-4 w-32 rounded bg-ink-100" />
            </div>
            <div className="space-y-2.5 px-5 py-4">
              <div className="h-3.5 w-full rounded bg-ink-100" />
              <div className="h-3.5 w-11/12 rounded bg-ink-100" />
              <div className="h-3.5 w-3/4 rounded bg-ink-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
