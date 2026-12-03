import { requireAdmin } from "@/lib/auth";
import FadeIn from "@/components/FadeIn";

export default async function AdminPage() {
  const { user } = await requireAdmin();

  const cards = ["Jobs", "Users", "Reports", "Archive"];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <FadeIn>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Admin console</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Operations</h1>
        <p className="mt-1 text-sm text-muted">Signed in as {user.email}</p>
      </FadeIn>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <FadeIn key={c} delay={0.1 + i * 0.05}>
            <div className="rounded-lg border border-border bg-surface p-6">
              <h2 className="font-display text-lg font-semibold">{c}</h2>
              <p className="mt-2 text-sm text-muted">Coming in a later phase.</p>
            </div>
          </FadeIn>
        ))}
      </div>
    </main>
  );
}
