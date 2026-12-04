export default function Loading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6" aria-busy="true">
      <div className="h-4 w-32 animate-pulse rounded bg-neutral-200" />
      <div className="mt-4 h-9 w-2/3 animate-pulse rounded bg-neutral-200" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-36 animate-pulse rounded-lg bg-neutral-100" />
        ))}
      </div>
    </main>
  );
}