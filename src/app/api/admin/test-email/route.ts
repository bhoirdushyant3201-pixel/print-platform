import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email";

export const runtime = "nodejs";

// Admin-only diagnostic: /api/admin/test-email?to=you@example.com
// Shows whether the key is present and exactly what Resend answered.
// Safe to delete once email delivery is confirmed.
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const to = new URL(req.url).searchParams.get("to") ?? "";
  const result = await sendEmail(
    to,
    "Print Platform test email",
    "<p>If you can read this, email delivery from Print Platform works.</p>"
  );

  return NextResponse.json({
    to,
    keyPresent: Boolean(process.env.RESEND_API_KEY),
    ...result,
  });
}
