import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calcPrice } from "@/lib/pricing";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

const Body = z.object({
  slug: z.string().min(1),
  w: z.coerce.number(),
  h: z.coerce.number(),
  material: z.string().min(1),
  qty: z.coerce.number(),
  designId: z.string().uuid().optional().nullable(),
  shipping: z.object({
    name: z.string().min(2).max(100),
    line1: z.string().min(3).max(200),
    city: z.string().min(2).max(100),
    postcode: z.string().min(3).max(20),
    country: z.string().min(2).max(60),
  }),
});

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  const b = parsed.data;

  const admin = createAdminClient();
    const { data: product, error: pErr } = await admin
    .from("products")
    .select("id, name, slug, param_schema, active, product_pricing(*)")
    .eq("slug", b.slug)
    .eq("active", true)
    .single();
  if (pErr) console.error("PRODUCT LOOKUP:", pErr.message, "slug:", b.slug);
  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

  const pricingRaw = product.product_pricing as unknown;
  const pricing = Array.isArray(pricingRaw) ? pricingRaw[0] : pricingRaw;
  if (!pricing) return NextResponse.json({ error: "Product has no pricing" }, { status: 500 });

  const { data: tiers } = await admin
    .from("volume_tiers")
    .select("min_qty, discount_pct")
    .eq("product_id", product.id);

  const input = { w: b.w, h: b.h, material: b.material, qty: b.qty };
  let price;
  try {
    price = calcPrice(
      { ...pricing, param_schema: product.param_schema },
      tiers ?? [],
      input
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  if (b.designId) {
    const { data: d } = await admin.from("designs").select("id, user_id").eq("id", b.designId).single();
    if (!d || d.user_id !== user.id)
      return NextResponse.json({ error: "Design not found" }, { status: 404 });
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
      shipping_address: b.shipping,
    })
    .select("id, order_number")
    .single();
  if (oErr || !order) return NextResponse.json({ error: "Could not create order" }, { status: 500 });

  const { error: iErr } = await admin.from("order_items").insert({
    order_id: order.id,
    product_id: product.id,
    design_id: b.designId ?? null,
    quantity: b.qty,
    unit_price: price.unitExact,
    discount_pct: price.discountPct,
    line_total: price.total,
    config: { name: product.name, slug: product.slug, w: b.w, h: b.h, material: b.material },
  });
  if (iErr) {
    await admin.from("orders").delete().eq("id", order.id);
    return NextResponse.json({ error: "Could not create order item" }, { status: 500 });
  }

  const site = new URL(req.url).origin || process.env.NEXT_PUBLIC_SITE_URL!;
  const discountNote = price.discountPct ? `, ${price.discountPct}% volume discount` : "";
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
            name: `${product.name} x ${b.qty}`,
            description: `${b.w}x${b.h} mm, ${b.material}${discountNote} (VAT incl.)`,
          },
        },
      },
    ],
    metadata: { order_id: order.id },
    success_url: `${site}/orders/${order.id}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/products/${product.slug}`,
  });

  return NextResponse.json({ url: session.url });
}