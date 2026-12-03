import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PrintButton from "./PrintButton";

type Item = {
  id: string;
  quantity: number;
  discount_pct: number | string;
  line_total: number | string;
  config: { name?: string; w?: number; h?: number; material?: string } | null;
};

async function Receipt({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { id } = await params;
  const { paid } = await searchParams;

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/login?next=/orders/${id}`);

  // Row level security: a customer can only read their own order.
  const { data: order } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", id)
    .single();
  if (!order) notFound();

  const money = (n: number | string) =>
    new Intl.NumberFormat("en-GB", { style: "currency", currency: order.currency }).format(Number(n));
  const isPaid = !!order.paid_at;
  const items = order.order_items as Item[];
  const ship = order.shipping_address as
    | { name: string; line1: string; city: string; postcode: string; country: string }
    | null;

  return (
    <article className="mx-auto max-w-2xl p-6 print:p-0">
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
        Invoice {order.invoice_number} · {new Date(order.created_at).toLocaleDateString("en-GB")} · Status: {order.status}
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
          {items.map((it) => (
            <tr key={it.id} className="border-b border-neutral-200">
              <td className="py-2">
                {it.config?.name}
                <br />
                <span className="opacity-60">
                  {it.config?.w}x{it.config?.h} mm, {it.config?.material}
                  {Number(it.discount_pct) > 0 && `, ${it.discount_pct}% volume discount`}
                </span>
              </td>
              <td>{it.quantity}</td>
              <td className="text-right">{money(it.line_total)}</td>
            </tr>
          ))}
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
    </article>
  );
}

export default function OrderPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-6">Loading...</p>}>
      <Receipt {...props} />
    </Suspense>
  );
}