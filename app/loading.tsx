export default function HomeLoading() {
  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner Skeleton */}
      <div className="w-full px-2 sm:px-4 md:px-6 pt-2 md:pt-4">
        <div className="mx-auto max-w-[1440px] rounded-2xl md:rounded-3xl bg-muted animate-pulse aspect-[16/9] md:aspect-[3.2/1]" />
      </div>

      {/* Category Circles Strip Skeleton */}
      <div className="mx-auto max-w-7xl px-4 py-6">
        <div className="flex gap-4 overflow-hidden justify-between">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2 shrink-0 w-20">
              <div className="size-16 rounded-full bg-muted animate-pulse" />
              <div className="h-3 w-14 rounded bg-muted animate-pulse" />
            </div>
          ))}
        </div>
      </div>

      {/* Featured Product Shelf Skeleton */}
      <div className="mx-auto max-w-7xl px-4 py-4 space-y-4">
        <div className="h-6 w-48 rounded bg-muted animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card p-3 space-y-3 animate-pulse">
              <div className="aspect-square w-full rounded-xl bg-muted" />
              <div className="h-4 w-3/4 rounded bg-muted" />
              <div className="h-4 w-1/2 rounded bg-muted" />
              <div className="h-5 w-2/5 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
