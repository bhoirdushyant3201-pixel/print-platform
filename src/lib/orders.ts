import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email";

/**
 * Idempotently marks an order as paid and moves it from "order" to "artwork".
 * Safe if called by both the Stripe webhook and the checkout success redirect.
 */
export async function markOrderPaid(params: {
  admin: SupabaseClient;
  orderId: string;
  paymentIntentId: string | null;
}) {
  const { admin, orderId, paymentIntentId } = params;
  const { data: order } = await admin
    .from("orders")
    .update({
      paid_at: new Date().toISOString(),
      stripe_payment_id: paymentIntentId,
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

  return Boolean(order);
}
