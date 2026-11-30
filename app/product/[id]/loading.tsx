export default function ProductDetailLoading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-4 md:py-8 pb-28 lg:pb-8 lg:px-8">
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Image Gallery Skeleton */}
        <div className="flex flex-col gap-4">
          <div className="aspect-square w-full rounded-3xl bg-muted animate-pulse" />
          <div className="hidden lg:flex gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="size-20 rounded-xl bg-muted animate-pulse shrink-0" />
            ))}
          </div>
        </div>

        {/* Details Panel Skeleton */}
        <div className="flex flex-col gap-5 animate-pulse">
          <div className="space-y-2">
            <div className="h-3 w-20 rounded bg-muted" />
            <div className="h-7 w-4/5 rounded bg-muted" />
            <div className="h-4 w-1/3 rounded bg-muted" />
          </div>

          <div className="h-10 w-44 rounded-xl bg-muted" />

          <div className="space-y-2 pt-2">
            <div className="h-4 w-28 rounded bg-muted" />
            <div className="flex gap-2">
              <div className="h-9 w-24 rounded-xl bg-muted" />
              <div className="h-9 w-24 rounded-xl bg-muted" />
              <div className="h-9 w-24 rounded-xl bg-muted" />
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="h-4 w-24 rounded bg-muted" />
            <div className="flex gap-2">
              <div className="h-9 w-20 rounded-xl bg-muted" />
              <div className="h-9 w-20 rounded-xl bg-muted" />
            </div>
          </div>

          <div className="flex gap-3 pt-4">
            <div className="h-12 flex-1 rounded-xl bg-muted" />
            <div className="h-12 flex-1 rounded-xl bg-muted" />
          </div>

          <div className="space-y-2 pt-4">
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-5/6 rounded bg-muted" />
            <div className="h-4 w-2/3 rounded bg-muted" />
          </div>
        </div>
      </div>
    </main>
  )
}
