import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text(); // raw body is required for signature checks

  let event;
  try {
    event = stripe.webhooks.constructEvent(raw, sig!, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    const orderId = s.metadata?.order_id;

    if (orderId) {
      const admin = createAdminClient();
      // .is("paid_at", null) makes this safe if Stripe retries the event.
      const { data: order } = await admin
        .from("orders")
        .update({
          paid_at: new Date().toISOString(),
          stripe_payment_id: typeof s.payment_intent === "string" ? s.payment_intent : null,
          status: "artwork",
        })
        .eq("id", orderId)
        .is("paid_at", null)
        .select("order_number, customer_email, total, currency")
        .maybeSingle();

      if (order?.customer_email) {
        await sendEmail(
          order.customer_email,
          `Order ${order.order_number} confirmed`,
          `<p>Thanks! We received your payment of ${order.currency} ${order.total} for order <b>${order.order_number}</b>.</p>
           <p>Next step: artwork and proof. Track it in your dashboard.</p>`
        );
      }
    }
  }

  return NextResponse.json({ received: true });
}