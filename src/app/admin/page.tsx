import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Placeholder } from "@/lib/designer";
import type { PrintFileRow } from "@/lib/printFiles";
import FadeIn from "@/components/FadeIn";
import ProofAction from "./ProofAction";
import PrintFilesAction from "./PrintFilesAction";
import StatusAction from "./StatusAction";

type OrderItem = {
  id: string;
  product_id: string;
  quantity: number;
  config: { name?: string; slug?: string; w?: number; h?: number; material?: string } | null;
};

type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  paid_at: string | null;
  total: number | string;
  customer_email: string | null;
  created_at: string;
  order_items: OrderItem[] | null;
};

type ReportOrder = {
  id: string;
  user_id: string;
  status: string;
  total: number | string;
  paid_at: string | null;
  order_items: { product_id: string; quantity: number; line_total: number | string }[] | null;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  corporate_account_id: string | null;
  created_at: string;
};

type ProofSummary = {
  id: string;
  order_id: string;
  version: number;
  status: "pending" | "approved" | "changes_requested" | "superseded";
  created_at: string;
};

type ApprovalNote = {
  proof_id: string;
  action: string;
  comment: string | null;
  created_at: string;
};

type SearchParams = {
  view?: string;
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  product?: string;
};

const STATUSES = ["quote", "order", "artwork", "proof", "production", "completed"] as const;

// The pipeline moves one step at a time. "production" needs an approved proof.
const NEXT_STATUS: Record<string, string | undefined> = {
  order: "artwork",
  artwork: "proof",
  proof: "production",
  production: "completed",
};
const NEXT_LABEL: Record<string, string> = {
  artwork: "Move to artwork",
  proof: "Move to proof",
  production: "Move to production",
  completed: "Mark completed",
};

const input = "rounded border border-border bg-background px-3 py-2 text-sm";
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { user } = await requireAdmin();
  const sp = await searchParams;
  const admin = createAdminClient();

  // ---- filters (all read from the URL, so the view is shareable) ----
  const view = sp.view === "archive" ? "archive" : "active";
  const q = (sp.q ?? "").replace(/[^\w@.\- ]/g, "").trim();
  const status = STATUSES.find((s) => s === sp.status);
  const dateFrom = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? sp.from : undefined;
  const dateTo = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? sp.to : undefined;
  const productSlug = sp.product?.trim() || undefined;

  let query = admin
    .from("orders")
    .select("*, order_items(id, product_id, quantity, config)");
  query = view === "archive" ? query.eq("status", "completed") : query.neq("status", "completed");
  if (status && view === "active") query = query.eq("status", status);
  if (dateFrom) query = query.gte("created_at", dateFrom);
  if (dateTo) query = query.lte("created_at", `${dateTo}T23:59:59.999Z`);
  if (q) query = query.or(`order_number.ilike.%${q}%,customer_email.ilike.%${q}%`);
  const { data: orderRows } = await query.order("created_at", { ascending: false }).limit(200);

  const fetched = (orderRows ?? []) as OrderRow[];
  // Product is filtered here because the product lives inside the item snapshot.
  const orders = productSlug
    ? fetched.filter((o) => (o.order_items ?? []).some((it) => it.config?.slug === productSlug))
    : fetched;
  const orderIds = orders.map((o) => o.id);

  // ---- lookups for reports, users and the product filter ----
  const [{ data: reportRows }, { data: productRows }, { data: divisionRows }, { data: profileRows }] =
    await Promise.all([
      admin
        .from("orders")
        .select("id, user_id, status, total, paid_at, order_items(product_id, quantity, line_total)")
        .limit(2000),
      admin.from("products").select("id, slug, name, division_id").order("name"),
      admin.from("divisions").select("*"),
      admin
        .from("profiles")
        .select("id, full_name, email, role, corporate_account_id, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

  const reportOrders = (reportRows ?? []) as ReportOrder[];
  const products = (productRows ?? []) as { id: string; slug: string; name: string; division_id: string }[];
  const users = (profileRows ?? []) as ProfileRow[];

  const divisionName = new Map<string, string>();
  for (const d of (divisionRows ?? []) as Record<string, unknown>[]) {
    divisionName.set(String(d.id), String(d.name ?? d.title ?? d.slug ?? "Division"));
  }
  const productDivision = new Map<string, string>();
  for (const p of products) productDivision.set(p.id, divisionName.get(p.division_id) ?? "Other");

  const byDivision = new Map<string, { orders: Set<string>; units: number; revenue: number }>();
  const ordersPerUser = new Map<string, number>();
  for (const o of reportOrders) {
    ordersPerUser.set(o.user_id, (ordersPerUser.get(o.user_id) ?? 0) + 1);
    if (!o.paid_at) continue;
    for (const it of o.order_items ?? []) {
      const name = productDivision.get(it.product_id) ?? "Other";
      const row = byDivision.get(name) ?? { orders: new Set<string>(), units: 0, revenue: 0 };
      row.orders.add(o.id);
      row.units += Number(it.quantity);
      row.revenue += Number(it.line_total);
      byDivision.set(name, row);
    }
  }
  const divisionStats = [...byDivision.entries()].sort((a, b) => b[1].revenue - a[1].revenue);

  const paidRevenue = reportOrders
    .filter((o) => !!o.paid_at)
    .reduce((sum, o) => sum + Number(o.total), 0);
  const awaitingProof = reportOrders.filter((o) => o.status === "artwork" || o.status === "proof").length;
  const readyForProd = reportOrders.filter((o) => o.status === "production").length;

  // ---- proofs, print files and approval notes for the listed orders ----
  const proofsByOrder = new Map<string, ProofSummary[]>();
  const latestNoteByProof = new Map<string, ApprovalNote>();
  const printFilesByOrder = new Map<string, PrintFileRow[]>();
  const placeholdersByProduct = new Map<string, string[]>();

  const { data: templateRows } = await admin
    .from("templates")
    .select("product_id, placeholders")
    .eq("active", true);
  for (const tpl of templateRows ?? []) {
    if (!placeholdersByProduct.has(tpl.product_id)) {
      const keys = ((tpl.placeholders ?? []) as Placeholder[]).map((p) => p.key);
      placeholdersByProduct.set(tpl.product_id, keys);
    }
  }

  if (orderIds.length > 0) {
    const [{ data: proofRows }, { data: printFileRows }] = await Promise.all([
      admin
        .from("proofs")
        .select("id, order_id, version, status, created_at")
        .in("order_id", orderIds)
        .order("version", { ascending: false }),
      admin
        .from("print_files")
        .select("*")
        .in("order_id", orderIds)
        .order("created_at", { ascending: false }),
    ]);

    const rawPrintFiles = (printFileRows ?? []) as PrintFileRow[];
    const signedPrintFiles = await Promise.all(
      rawPrintFiles.map(async (f) => {
        const { data: signed } = await admin.storage
          .from("print-files")
          .createSignedUrl(f.storage_path, 3600, { download: f.file_name });
        return { ...f, signedUrl: signed?.signedUrl ?? null };
      })
    );
    for (const pf of signedPrintFiles) {
      const arr = printFilesByOrder.get(pf.order_id) ?? [];
      arr.push(pf);
      printFilesByOrder.set(pf.order_id, arr);
    }

    const proofs = (proofRows ?? []) as ProofSummary[];
    for (const p of proofs) {
      const arr = proofsByOrder.get(p.order_id) ?? [];
      arr.push(p);
      proofsByOrder.set(p.order_id, arr);
    }

    const proofIds = proofs.map((p) => p.id);
    if (proofIds.length > 0) {
      const { data: approvalRows } = await admin
        .from("proof_approvals")
        .select("proof_id, action, comment, created_at")
        .in("proof_id", proofIds)
        .order("created_at", { ascending: false });
      for (const a of (approvalRows ?? []) as ApprovalNote[]) {
        if (!latestNoteByProof.has(a.proof_id)) {
          latestNoteByProof.set(a.proof_id, a);
        }
      }
    }
  }

  const tab = (active: boolean) =>
    `rounded px-3 py-1.5 text-sm font-medium ${
      active ? "bg-accent text-accent-fg" : "border border-border bg-background hover:bg-surface"
    }`;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <FadeIn>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Admin console</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Operations &amp; Proof Gate</h1>
        <p className="mt-1 text-sm text-muted">Signed in as {user.email}</p>
      </FadeIn>

      {/* Reports */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Total orders</p>
          <p className="mt-2 font-display text-2xl font-bold">{reportOrders.length}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Paid revenue</p>
          <p className="mt-2 font-display text-2xl font-bold">{gbp.format(paidRevenue)}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Artwork / Proof</p>
          <p className="mt-2 font-display text-2xl font-bold">{awaitingProof}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Unlocked for production</p>
          <p className="mt-2 font-display text-2xl font-bold">{readyForProd}</p>
        </div>
      </div>

      <section className="mt-6 rounded-lg border border-border bg-surface p-6">
        <h2 className="font-display text-lg font-semibold">Throughput by division</h2>
        <p className="mt-1 text-sm text-muted">Paid orders only, grouped by the product&apos;s division.</p>
        {divisionStats.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No paid orders yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wider text-muted">
                  <th className="py-2">Division</th>
                  <th>Orders</th>
                  <th>Units</th>
                  <th className="text-right">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {divisionStats.map(([name, s]) => (
                  <tr key={name} className="border-b border-border">
                    <td className="py-2 font-medium">{name}</td>
                    <td>{s.orders.size}</td>
                    <td>{s.units}</td>
                    <td className="text-right">{gbp.format(s.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Job queue */}
      <section className="mt-6 rounded-lg border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">Production &amp; Proof Queue</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin" className={tab(view === "active")}>
              Active
            </Link>
            <Link href="/admin?view=archive" className={tab(view === "archive")}>
              Archive
            </Link>
            {/* Plain link: this is a file download, not a page. */}
            <a
              href="/api/admin/export"
              className="rounded border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-surface"
            >
              Export Xero CSV
            </a>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted">
          {view === "archive"
            ? "Completed jobs, kept for fast retrieval on repeat and event orders."
            : "Issue versioned proofs for paid jobs. Print-ready files remain locked until the customer approves."}
        </p>

        <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input type="hidden" name="view" value={view} />
          <input
            name="q"
            defaultValue={q}
            placeholder="Order no. or customer email"
            className={`${input} lg:col-span-2`}
          />
          {view === "active" ? (
            <select name="status" defaultValue={status ?? ""} className={input}>
              <option value="">All statuses</option>
              {STATUSES.filter((s) => s !== "completed").map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : (
            <span />
          )}
          <select name="product" defaultValue={productSlug ?? ""} className={input}>
            <option value="">All products</option>
            {products.map((p) => (
              <option key={p.id} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
          <input type="date" name="from" defaultValue={dateFrom} className={input} aria-label="From date" />
          <input type="date" name="to" defaultValue={dateTo} className={input} aria-label="To date" />
          <div className="flex gap-2 lg:col-span-6">
            <button
              type="submit"
              className="rounded bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:opacity-90"
            >
              Apply filters
            </button>
            <Link
              href={view === "archive" ? "/admin?view=archive" : "/admin"}
              className="rounded border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-surface"
            >
              Reset
            </Link>
            <span className="self-center text-xs text-muted">{orders.length} job(s)</span>
          </div>
        </form>

        {orders.length === 0 ? (
          <p className="mt-6 text-sm text-muted">
            {view === "archive" ? "No completed orders match." : "No orders match these filters."}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-border">
            {orders.map((order) => {
              const items = order.order_items ?? [];
              const orderProofs = proofsByOrder.get(order.id) ?? [];
              const latestProof = orderProofs[0];
              const approvedProof = orderProofs.find((p) => p.status === "approved");
              const unlocked =
                Boolean(approvedProof) &&
                (order.status === "production" || order.status === "completed");
              const latestNote = latestProof ? latestNoteByProof.get(latestProof.id) : undefined;
              const nextVersion = (latestProof?.version ?? 0) + 1;
              const canIssueProof =
                Boolean(order.paid_at) &&
                order.status !== "completed" &&
                order.status !== "production";
              const orderPrintFiles = printFilesByOrder.get(order.id) ?? [];
              const placeholderKeys = items[0]?.product_id
                ? (placeholdersByProduct.get(items[0].product_id) ?? [])
                : [];
              const nextStatus = NEXT_STATUS[order.status];
              const canAdvance =
                Boolean(order.paid_at) &&
                Boolean(nextStatus) &&
                (nextStatus !== "production" || Boolean(approvedProof));

              return (
                <div key={order.id} className="space-y-3 py-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/orders/${order.id}`} className="font-mono text-sm font-bold hover:text-accent">
                          {order.order_number}
                        </Link>
                        <span className="rounded border border-border bg-background px-2 py-0.5 text-xs font-medium uppercase">
                          {order.status}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-medium ${
                            unlocked
                              ? "bg-green-100 text-green-900"
                              : "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {unlocked
                            ? `Print files unlocked (v${approvedProof?.version})`
                            : "Print files locked"}
                        </span>
                        {!order.paid_at && <span className="text-xs text-amber-700">Unpaid</span>}
                      </div>

                      <p className="text-sm text-muted">
                        {order.customer_email ?? "No email"} · {gbp.format(Number(order.total))} ·{" "}
                        {items
                          .map(
                            (it) =>
                              `${it.config?.name ?? "Item"} (${it.config?.w}x${it.config?.h} mm, ${it.config?.material}, qty ${it.quantity})`
                          )
                          .join("; ")}
                      </p>

                      {latestProof && (
                        <p className="text-xs text-muted">
                          Latest proof: <strong>v{latestProof.version}</strong> ({latestProof.status.replace("_", " ")})
                          {latestNote?.comment ? ` — "${latestNote.comment}"` : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {canIssueProof && <ProofAction orderId={order.id} nextVersion={nextVersion} />}
                      {canAdvance && nextStatus && (
                        <StatusAction
                          orderId={order.id}
                          to={nextStatus}
                          label={NEXT_LABEL[nextStatus] ?? `Move to ${nextStatus}`}
                        />
                      )}
                      <Link href={`/orders/${order.id}`} className="text-xs font-medium text-accent hover:underline">
                        Inspect →
                      </Link>
                    </div>
                  </div>

                  {unlocked && (
                    <PrintFilesAction
                      orderId={order.id}
                      files={orderPrintFiles}
                      placeholderKeys={placeholderKeys}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Users */}
      <details className="mt-6 rounded-lg border border-border bg-surface p-6">
        <summary className="cursor-pointer font-display text-lg font-semibold">
          Users ({users.length})
        </summary>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wider text-muted">
                <th className="py-2">Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Orders</th>
                <th>Account</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-border">
                  <td className="py-2">{u.full_name ?? "-"}</td>
                  <td>{u.email ?? "-"}</td>
                  <td>
                    <span className="rounded border border-border bg-background px-2 py-0.5 text-xs uppercase">
                      {u.role}
                    </span>
                  </td>
                  <td>{ordersPerUser.get(u.id) ?? 0}</td>
                  <td className="text-xs text-muted">
                    {u.corporate_account_id ? "Corporate" : "Individual"}
                  </td>
                  <td>{new Date(u.created_at).toLocaleDateString("en-GB")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </main>
  );
}
