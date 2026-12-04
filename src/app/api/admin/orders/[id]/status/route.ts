// Save as: src/app/api/admin/orders/[id]/status/route.ts
// Admin-only. Moves an order one step along the pipeline:
//   order -> artwork -> proof -> production -> completed
// Optional JSON body { "to": "<status>" } can name the target; it must still be a valid step.
// The orders_status_log trigger writes the order_status_history row.
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const NEXT: Record<string, string> = {
  quote: "order",
  order: "artwork",
  artwork: "proof",
  proof: "production",
  production: "completed",
};

// A failed email is logged but never undoes the status change.
async function sendCompletionEmail(to: string, orderNumber: string) {
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "Print Platform <onboarding@resend.dev>",
      to,
      subject: `Order ${orderNumber} completed`,
      html: `<p>Your order <strong>${orderNumber}</strong> is complete.</p><p>You can view or reorder it from your dashboard.</p>`,
    });
    if (error) console.error("email failed:", error.message);
  } catch (e) {
    console.error("email failed:", (e as Error).message);
  }
}

async function handle(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;

  // 1. Must be a logged-in admin (checked on the server).
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  // 2. Load the order.
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, status, paid_at, order_number, customer_email")
    .eq("id", id)
    .single();
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const next = NEXT[order.status as string];
  if (!next) return NextResponse.json({ error: "Order is already completed" }, { status: 400 });

  // Optional explicit target: only the single next step is allowed.
  const body = (await req.json().catch(() => null)) as { to?: string } | null;
  if (body?.to && body.to !== next) {
    return NextResponse.json({ error: `Next step from ${order.status} is ${next}` }, { status: 400 });
  }

  // 3. Business rules.
  if (!order.paid_at) {
    return NextResponse.json({ error: "Order is not paid yet" }, { status: 400 });
  }
  if (next === "production") {
    const { data: approved } = await admin
      .from("proofs")
      .select("id")
      .eq("order_id", id)
      .eq("status", "approved")
      .limit(1);
    if (!approved || approved.length === 0) {
      return NextResponse.json({ error: "Production needs an approved proof" }, { status: 400 });
    }
  }

  // 4. Update (the DB trigger logs the change).
  const { error } = await admin.from("orders").update({ status: next }).eq("id", id);
  if (error) {
    console.error("status update failed:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // 5. Completion alert.
  if (next === "completed" && order.customer_email) {
    await sendCompletionEmail(order.customer_email, order.order_number);
  }

  return NextResponse.json({ ok: true, status: next });
}

export const POST = handle;
export const PATCH = handle;
