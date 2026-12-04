// Save as: src/app/api/reorder/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcPrice } from "@/lib/pricing";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

const Body = z.object({ orderId: z.string().uuid() });
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// One-click reorder: same configuration, design and address, at today's price.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return fail("Please log in", 401);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request", 400);

  const admin = createAdminClient();

  // The user_id filter stops anyone reordering another customer's order.
  const { data: old } = await admin
    .from("orders")
    .select("id, paid_at, shipping_address, order_items(product_id, design_id, quantity, config)")
    .eq("id", parsed.data.orderId)
    .eq("user_id", user.id)
    .single();
  const item = old?.order_items?.[0];
  if (!old || !item) return fail("Order not found", 404);
  if (!old.paid_at || !old.shipping_address) return fail("This order cannot be reordered", 400);

  const { data: product } = await admin
    .from("products")
    .select("id, name, slug, param_schema, active, product_pricing(*)")
    .eq("id", item.product_id)
    .eq("active", true)
    .single();
  if (!product) return fail("This product is no longer available", 404);

  const pricingRaw = product.product_pricing as unknown;
  const pricing = Array.isArray(pricingRaw) ? pricingRaw[0] : pricingRaw;
  if (!pricing) return fail("Product has no pricing", 500);

  const { data: tiers } = await admin
    .from("volume_tiers")
    .select("min_qty, discount_pct")
    .eq("product_id", product.id);

  const config = item.config as { w: number; h: number; material: string };
  const qty = Number(item.quantity);
  let price;
  try {
    price = calcPrice(
      { ...pricing, param_schema: product.param_schema },
      tiers ?? [],
      { w: Number(config.w), h: Number(config.h), material: config.material, qty }
    );
  } catch (e) {
    return fail((e as Error).message, 400);
  }

  if (item.design_id) {
    const { data: d } = await admin.from("designs").select("user_id").eq("id", item.design_id).single();
    if (!d || d.user_id !== user.id) return fail("Design not found", 404);
  }

  const { data: order, error: oErr } = await admin
    .from("orders")
    .insert({
      user_id: user.id,
      status: "order",
      currency: price.currency,
      subtotal: round2(price.total + price.discountAmount),
      discount_total: price.discountAmount,
      vat_total: price.vat,
      total: price.total,
      customer_email: user.email,
      shipping_address: old.shipping_address,
      reordered_from: old.id,
    })
    .select("id")
    .single();
  if (oErr || !order) {
    console.error("REORDER INSERT:", oErr?.message);
    return fail(`Could not create order: ${oErr?.message ?? "unknown error"}`, 500);
  }

  const { error: iErr } = await admin.from("order_items").insert({
    order_id: order.id,
    product_id: product.id,
    design_id: item.design_id,
    quantity: qty,
    unit_price: price.unitExact,
    discount_pct: price.discountPct,
    line_total: price.total,
    config: { name: product.name, slug: product.slug, w: config.w, h: config.h, material: config.material },
  });
  if (iErr) {
    await admin.from("orders").delete().eq("id", order.id);
    return fail("Could not create order item", 500);
  }

  const site = new URL(req.url).origin;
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
            name: `${product.name} x ${qty}`,
            description: `${config.w}x${config.h} mm, ${config.material} (VAT incl.)`,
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
