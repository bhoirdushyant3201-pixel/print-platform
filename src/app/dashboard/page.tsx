import { requireUser } from "@/lib/auth";
import FadeIn from "@/components/FadeIn";

export default async function Dashboard() {
  const { user, profile } = await requireUser("/dashboard");

  const cards = ["Order history", "Saved designs", "Active proofs", "Receipts"];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <FadeIn>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Customer dashboard</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">
          Welcome{profile?.full_name ? `, ${profile.full_name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {user.email} · role: {profile?.role ?? "customer"}
        </p>
      </FadeIn>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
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
