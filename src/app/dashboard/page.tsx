import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import FadeIn from "@/components/FadeIn";

type OrderItemSummary = {
  quantity: number;
  design_id: string | null;
  config: { name?: string; slug?: string; w?: number; h?: number; material?: string } | null;
};

type OrderSummary = {
  id: string;
  order_number: string;
  status: string;
  currency: string;
  total: number | string;
  paid_at: string | null;
  created_at: string;
  order_items: OrderItemSummary[];
};

type ProofMini = {
  id: string;
  order_id: string;
  version: number;
  status: string;
};

type SavedDesign = {
  id: string;
  name: string;
  is_approved: boolean;
  created_at: string;
  templates: {
    name: string;
    width_mm: number | string;
    height_mm: number | string;
    products: { slug: string; name: string } | null;
  } | null;
};

// Builds the pre-filled checkout link used by "Reorder". The checkout page and
// the /api/checkout route re-price everything at today's prices.
function reorderHref(o: OrderSummary): string | null {
  const it = o.order_items?.[0];
  const c = it?.config;
  if (!it || !c?.slug || !c.w || !c.h || !c.material) return null;
  const params = new URLSearchParams({
    w: String(c.w),
    h: String(c.h),
    material: c.material,
    qty: String(it.quantity),
  });
  if (it.design_id) params.set("design", it.design_id);
  params.set("reorder", o.id);
  return `/checkout/${c.slug}?${params.toString()}`;
}

export default async function Dashboard() {
  const { supabase, user, profile } = await requireUser("/dashboard");

  const [{ data: orderRows }, { data: designRows }] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, order_number, status, currency, total, paid_at, created_at, order_items(quantity, design_id, config)"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("designs")
      .select("id, name, is_approved, created_at, templates(name, width_mm, height_mm, products(slug, name))")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  const orders = (orderRows ?? []) as unknown as OrderSummary[];
  const designs = (designRows ?? []) as unknown as SavedDesign[];

  const orderIds = orders.map((o) => o.id);
  const proofsByOrder = new Map<string, ProofMini[]>();
  if (orderIds.length > 0) {
    const admin = createAdminClient();
    const { data: proofRows } = await admin
      .from("proofs")
      .select("id, order_id, version, status")
      .in("order_id", orderIds)
      .order("version", { ascending: false });
    for (const p of (proofRows ?? []) as ProofMini[]) {
      const list = proofsByOrder.get(p.order_id) ?? [];
      list.push(p);
      proofsByOrder.set(p.order_id, list);
    }
  }

  const activeProofOrders = orders.filter((o) =>
    proofsByOrder
      .get(o.id)
      ?.some((p) => p.status === "pending" || p.status === "changes_requested")
  );

  const formatMoney = (currency: string, val: number | string) =>
    new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(Number(val));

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

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-lg font-semibold">Active proofs</h2>
          {activeProofOrders.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No proofs awaiting your review right now.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {activeProofOrders.map((o) => {
                const latest = proofsByOrder.get(o.id)![0];
                return (
                  <li
                    key={o.id}
                    className="flex items-center justify-between gap-3 rounded border border-orange-300 bg-orange-50/50 p-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold">
                        {o.order_number} · Proof v{latest.version}
                      </p>
                      <p className="text-xs uppercase text-muted">{latest.status.replace("_", " ")}</p>
                    </div>
                    <Link
                      href={`/orders/${o.id}`}
                      className="rounded bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90"
                    >
                      Review proof →
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-lg font-semibold">Saved designs</h2>
          {designs.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              No saved designs yet. Open any product to design and save artwork.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border text-sm">
              {designs.map((d) => {
                const tpl = d.templates;
                const prod = tpl?.products;
                return (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-medium">
                        {d.name}{" "}
                        {d.is_approved && (
                          <span className="ml-1 rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-900">
                            Approved
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted">
                        {prod?.name ?? "Custom product"}
                        {tpl ? ` · ${tpl.name} · ${Number(tpl.width_mm)}×${Number(tpl.height_mm)} mm` : ""} ·{" "}
                        {new Date(d.created_at).toLocaleDateString("en-GB")}
                      </p>
                    </div>
                    {prod?.slug && (
                      <Link
                        href={`/designer/${prod.slug}`}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Open designer →
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-border bg-surface p-6 lg:col-span-2">
          <h2 className="font-display text-lg font-semibold">Order history &amp; receipts</h2>
          {orders.length === 0 ? (
            <p className="mt-2 text-sm text-muted">You haven&apos;t placed any orders yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-border text-sm">
              {orders.map((o) => {
                const latestProof = proofsByOrder.get(o.id)?.[0] ?? null;
                const again = o.paid_at ? reorderHref(o) : null;
                return (
                  <div
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-semibold">
                        {o.order_number}{" "}
                        <span className="ml-1 rounded border border-border bg-background px-2 py-0.5 text-xs font-medium uppercase">
                          {o.status}
                        </span>
                        {latestProof && (
                          <span className="ml-2 text-xs font-normal text-muted">
                            Proof v{latestProof.version} ({latestProof.status.replace("_", " ")})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted">
                        {new Date(o.created_at).toLocaleDateString("en-GB")} ·{" "}
                        {o.order_items
                          ?.map(
                            (it) =>
                              `${it.config?.name ?? "Item"} (${it.config?.w}x${it.config?.h} mm, qty ${it.quantity})`
                          )
                          .join(", ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-semibold">{formatMoney(o.currency, o.total)}</span>
                      {again && (
                        <Link
                          href={again}
                          className="rounded border border-border bg-background px-3 py-1 text-xs font-semibold hover:bg-surface"
                        >
                          Reorder
                        </Link>
                      )}
                      <Link
                        href={`/orders/${o.id}`}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        {o.paid_at ? "Receipt & proof →" : "View order →"}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
