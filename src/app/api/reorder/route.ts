// POST /api/reorder  { orderId }
// True one-click reorder: copies a paid order (item, config, design, address),
// re-prices it at TODAY's prices on the server, and returns a Stripe Checkout URL.
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcPrice, type Pricing } from "@/lib/pricing";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

const Body = z.object({ orderId: z.string().uuid() });
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

type OldItem = {
  product_id: string;
  design_id: string | null;
  quantity: number;
  config: { w?: number; h?: number; material?: string } | null;
};

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const admin = createAdminClient();

  // Ownership is checked in code because the service role bypasses RLS.
  const { data: old } = await admin
    .from("orders")
    .select("id, user_id, paid_at, shipping_address, order_items(product_id, design_id, quantity, config)")
    .eq("id", parsed.data.orderId)
    .single();
  if (!old || old.user_id !== user.id) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }
  if (!old.paid_at) {
    return NextResponse.json({ error: "Only paid orders can be reordered" }, { status: 400 });
  }

  const item = (old.order_items as OldItem[] | null)?.[0];
  if (!item) return NextResponse.json({ error: "Order has no items" }, { status: 400 });
  const cfg = item.config ?? {};

  const { data: product } = await admin
    .from("products")
    .select("id, name, slug, param_schema, active, product_pricing(*)")
    .eq("id", item.product_id)
    .eq("active", true)
    .single();
  if (!product) return NextResponse.json({ error: "Product is no longer available" }, { status: 404 });

  const pricingRaw = product.product_pricing as unknown;
  const pricingRow = (Array.isArray(pricingRaw) ? pricingRaw[0] : pricingRaw) as Record<string, unknown> | null;
  if (!pricingRow) return NextResponse.json({ error: "Product has no pricing" }, { status: 500 });

  const { data: tiers } = await admin
    .from("volume_tiers")
    .select("min_qty, discount_pct")
    .eq("product_id", product.id);

  let price;
  try {
    price = calcPrice(
      { ...pricingRow, param_schema: product.param_schema } as unknown as Pricing,
      tiers ?? [],
      { w: Number(cfg.w), h: Number(cfg.h), material: String(cfg.material), qty: item.quantity }
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  const base = {
    user_id: user.id,
    status: "order",
    currency: price.currency,
    subtotal: round2(price.total + price.discountAmount),
    discount_total: price.discountAmount,
    vat_total: price.vat,
    total: price.total,
    customer_email: user.email,
    shipping_address: old.shipping_address,
  };

  // Record the link to the original order. If the column doesn't exist, retry without it.
  let ins = await admin
    .from("orders")
    .insert({ ...base, reordered_from: old.id })
    .select("id, order_number")
    .single();
  if (ins.error && /reordered_from/.test(ins.error.message)) {
    ins = await admin.from("orders").insert(base).select("id, order_number").single();
  }
  const order = ins.data;
  if (ins.error || !order) return NextResponse.json({ error: "Could not create order" }, { status: 500 });

  const { error: iErr } = await admin.from("order_items").insert({
    order_id: order.id,
    product_id: product.id,
    design_id: item.design_id,
    quantity: item.quantity,
    unit_price: price.unitExact,
    discount_pct: price.discountPct,
    line_total: price.total,
    config: item.config,
  });
  if (iErr) {
    await admin.from("orders").delete().eq("id", order.id);
    return NextResponse.json({ error: "Could not create order item" }, { status: 500 });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL!;
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: user.email ?? undefined,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: price.currency.toLowerCase(),
          unit_amount: Math.round(price.total * 100),
          product_data: {
            name: `${product.name} x ${item.quantity} (reorder)`,
            description: `${cfg.w}x${cfg.h} mm, ${cfg.material} (VAT incl.)`,
          },
        },
      },
    ],
    metadata: { order_id: order.id },
    success_url: `${site}/orders/${order.id}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/dashboard`,
  });

  return NextResponse.json({ url: session.url });
}
