import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { markOrderPaid } from "@/lib/orders";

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
      await markOrderPaid({
        admin,
        orderId,
        paymentIntentId: typeof s.payment_intent === "string" ? s.payment_intent : null,
      });
    }
  }

  return NextResponse.json({ received: true });
}