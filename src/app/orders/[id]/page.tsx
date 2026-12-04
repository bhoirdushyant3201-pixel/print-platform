import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CanvasDoc } from "@/lib/designer";
import { markOrderPaid } from "@/lib/orders";
import { buildArtworkSvg } from "@/lib/printFiles";
import { getOrderApprovalGate, getOrderProofsWithUrls } from "@/lib/proofs";
import { stripe } from "@/lib/stripe";
import PrintButton from "./PrintButton";
import ProofReview from "./ProofReview";

type DesignJoin = {
  id: string;
  name: string;
  canvas: CanvasDoc | null;
};

type Item = {
  id: string;
  quantity: number;
  discount_pct: number | string;
  line_total: number | string;
  config: { name?: string; w?: number; h?: number; material?: string } | null;
  designs: DesignJoin | DesignJoin[] | null;
};

async function Receipt({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; session_id?: string }>;
}) {
  const { id } = await params;
  const { paid, session_id: sessionId } = await searchParams;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/login?next=/orders/${id}`);

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();
  const isAdmin = profile?.role === "admin";

  // Customers only read their own orders via RLS; admins can inspect any order.
  const admin = createAdminClient();
  const orderQuery = isAdmin
    ? admin.from("orders").select("*, order_items(*, designs(id, name, canvas))").eq("id", id).maybeSingle()
    : supabase.from("orders").select("*, order_items(*, designs(id, name, canvas))").eq("id", id).maybeSingle();

  const { data: order } = await orderQuery;
  if (!order) notFound();

  // Confirm Stripe payment on redirect when webhook hasn't arrived (e.g. local dev without stripe listen).
  if (!order.paid_at && sessionId && sessionId.startsWith("cs_")) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.payment_status === "paid" && session.metadata?.order_id === order.id) {
        const pi = typeof session.payment_intent === "string" ? session.payment_intent : null;
        await markOrderPaid({ admin, orderId: order.id, paymentIntentId: pi });
        order.paid_at = new Date().toISOString();
        order.status = "artwork";
      }
    } catch {
      // Ignore invalid or expired session IDs; webhook remains authoritative.
    }
  }

  const [proofs, gate] = await Promise.all([
    getOrderProofsWithUrls(admin, order.id),
    getOrderApprovalGate(admin, order.id),
  ]);

  const money = (n: number | string) =>
    new Intl.NumberFormat("en-GB", { style: "currency", currency: order.currency }).format(Number(n));
  const isPaid = !!order.paid_at;
  const items = order.order_items as Item[];
  const ship = order.shipping_address as
    | { name: string; line1: string; city: string; postcode: string; country: string }
    | null;

  return (
    <article className="mx-auto max-w-2xl p-6 print:p-0">
      <div className="mb-4 flex items-center justify-between text-sm print:hidden">
        <Link href="/dashboard" className="text-neutral-500 hover:text-neutral-900">
          ← Back to dashboard
        </Link>
        {isAdmin && (
          <Link href="/admin" className="text-orange-600 hover:underline">
            Admin console →
          </Link>
        )}
      </div>

      {paid && (
        <p className="mb-4 rounded bg-green-100 p-3 text-green-900 print:hidden">
          {isPaid
            ? "Payment received. Thank you!"
            : "Payment is processing. Refresh in a few seconds."}
        </p>
      )}

      <h1 className="text-2xl font-bold">
        {isPaid ? "Receipt" : "Order"} {order.order_number}
      </h1>
      <p className="text-sm opacity-70">
        Invoice {order.invoice_number} · {new Date(order.created_at).toLocaleDateString("en-GB")} · Status:{" "}
        <span className="font-semibold uppercase">{order.status}</span>
      </p>

      <table className="mt-6 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-400">
            <th className="py-2">Item</th>
            <th>Qty</th>
            <th className="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const design = Array.isArray(it.designs) ? it.designs[0] : it.designs;
            const designPreviewUri = design?.canvas
              ? `data:image/svg+xml;base64,${Buffer.from(
                  buildArtworkSvg({
                    productName: it.config?.name ?? "Custom print",
                    widthMm: Number(it.config?.w ?? design.canvas.widthMm ?? 100),
                    heightMm: Number(it.config?.h ?? design.canvas.heightMm ?? 100),
                    bleedMm: design.canvas.bleedMm ?? 3,
                    dpi: 120,
                    material: it.config?.material ?? "standard",
                    quantity: it.quantity,
                    canvas: design.canvas,
                  }).svg
                ).toString("base64")}`
              : null;

            return (
              <tr key={it.id} className="border-b border-neutral-200">
                <td className="py-2">
                  {it.config?.name}
                  <br />
                  <span className="opacity-60">
                    {it.config?.w}x{it.config?.h} mm, {it.config?.material}
                    {Number(it.discount_pct) > 0 && `, ${it.discount_pct}% volume discount`}
                  </span>
                  {design && (
                    <div className="mt-2 space-y-1.5">
                      <p className="text-xs font-medium text-neutral-700">
                        Attached design: {design.name}
                      </p>
                      {designPreviewUri && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={designPreviewUri}
                          alt={design.name}
                          className="max-h-36 rounded border border-neutral-300 bg-white object-contain"
                        />
                      )}
                    </div>
                  )}
                </td>
                <td className="align-top py-2">{it.quantity}</td>
                <td className="align-top py-2 text-right">{money(it.line_total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <dl className="ml-auto mt-4 w-64 space-y-1 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
        <div className="flex justify-between"><dt>Discount</dt><dd>-{money(order.discount_total)}</dd></div>
        <div className="flex justify-between"><dt>VAT included</dt><dd>{money(order.vat_total)}</dd></div>
        <div className="flex justify-between border-t border-neutral-400 pt-1 font-bold">
          <dt>Total</dt><dd>{money(order.total)}</dd>
        </div>
      </dl>

      {ship && (
        <p className="mt-6 text-sm opacity-80">
          Ship to: {ship.name}, {ship.line1}, {ship.city}, {ship.postcode}, {ship.country}
        </p>
      )}

      <div className="mt-6 print:hidden">
        <PrintButton />
      </div>

      <ProofReview
        orderId={order.id}
        proofs={proofs}
        gate={gate}
        canRespond={order.user_id === auth.user.id}
      />
    </article>
  );
}

export default function OrderPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; session_id?: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-6">Loading...</p>}>
      <Receipt {...props} />
    </Suspense>
  );
}
