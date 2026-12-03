import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createProofVersion } from "@/lib/proofs";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: orderId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let file: File | null = null;
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const maybeFile = form?.get("file");
    if (maybeFile instanceof File && maybeFile.size > 0) {
      file = maybeFile;
    }
  }

  try {
    const admin = createAdminClient();
    const proof = await createProofVersion({
      admin,
      orderId,
      actorId: user.id,
      file,
    });
    return NextResponse.json({ proof }, { status: 201 });
  } catch (e) {
    const msg = (e as Error).message || "Could not create proof";
    const status = msg === "Order not found" ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
