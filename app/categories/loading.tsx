export default function CategoriesLoading() {
  return (
    <div className="fixed inset-x-0 bottom-0 top-[68px] md:static md:min-h-[calc(100vh-140px)] flex flex-col bg-white dark:bg-zinc-950">
      <div className="shrink-0 h-[52px] border-b border-slate-200 dark:border-zinc-800 px-4 flex items-center justify-between animate-pulse">
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-full bg-muted" />
          <div className="h-5 w-28 rounded bg-muted" />
        </div>
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-full bg-muted" />
          <div className="size-8 rounded-full bg-muted" />
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Left Sidebar Skeleton */}
        <div className="w-[104px] md:w-[220px] shrink-0 border-r border-slate-200 dark:border-zinc-800 p-2 space-y-3 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex flex-col md:flex-row items-center gap-2 p-2">
              <div className="size-10 rounded-xl bg-muted shrink-0" />
              <div className="h-3 w-16 md:w-28 rounded bg-muted" />
            </div>
          ))}
        </div>

        {/* Right Brands Grid Skeleton */}
        <div className="flex-1 p-4 space-y-4 animate-pulse">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-3">
            <div className="space-y-1.5">
              <div className="h-5 w-36 rounded bg-muted" />
              <div className="h-3 w-24 rounded bg-muted" />
            </div>
            <div className="h-7 w-24 rounded-full bg-muted" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-slate-200 dark:border-zinc-800 p-2.5 space-y-2">
                <div className="w-full aspect-[16/10] rounded-lg bg-muted" />
                <div className="h-3.5 w-16 mx-auto rounded bg-muted" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
