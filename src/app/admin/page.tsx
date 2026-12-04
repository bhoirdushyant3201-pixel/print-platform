import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Placeholder } from "@/lib/designer";
import type { PrintFileRow } from "@/lib/printFiles";
import FadeIn from "@/components/FadeIn";
import ProofAction from "./ProofAction";
import PrintFilesAction from "./PrintFilesAction";

type OrderItem = {
  id: string;
  product_id: string;
  quantity: number;
  config: { name?: string; w?: number; h?: number; material?: string } | null;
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

export default async function AdminPage() {
  const { user } = await requireAdmin();
  const admin = createAdminClient();

  const { data: orderRows } = await admin
    .from("orders")
    .select("*, order_items(id, product_id, quantity, config)")
    .order("created_at", { ascending: false })
    .limit(50);

  const orders = orderRows ?? [];
  const orderIds = orders.map((o) => o.id);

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

  const paidRevenue = orders
    .filter((o) => !!o.paid_at)
    .reduce((sum, o) => sum + Number(o.total), 0);
  const awaitingProof = orders.filter((o) => o.status === "artwork" || o.status === "proof").length;
  const readyForProd = orders.filter((o) => o.status === "production").length;

  const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <FadeIn>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Admin console</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Operations &amp; Proof Gate</h1>
        <p className="mt-1 text-sm text-muted">Signed in as {user.email}</p>
      </FadeIn>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Total orders</p>
          <p className="mt-2 font-display text-2xl font-bold">{orders.length}</p>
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

      <section className="mt-8 rounded-lg border border-border bg-surface p-6">
        <h2 className="font-display text-lg font-semibold">Production &amp; Proof Queue</h2>
        <p className="mt-1 text-sm text-muted">
          Issue versioned proofs (`v1`, `v2`, ...) for paid jobs. Print-ready files remain locked until the customer approves.
        </p>

        {orders.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No orders yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-border">
            {orders.map((order) => {
              const items = (order.order_items ?? []) as OrderItem[];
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
                        {!order.paid_at && (
                          <span className="text-xs text-amber-700">Unpaid</span>
                        )}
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
                      {canIssueProof && (
                        <ProofAction orderId={order.id} nextVersion={nextVersion} />
                      )}
                      <Link
                        href={`/orders/${order.id}`}
                        className="text-xs font-medium text-accent hover:underline"
                      >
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
    </main>
  );
}
