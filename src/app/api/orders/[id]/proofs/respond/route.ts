import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { respondToProof } from "@/lib/proofs";

export const runtime = "nodejs";

const Body = z.object({
  proofId: z.uuid(),
  action: z.enum(["approved", "changes_requested"]),
  comment: z.string().max(1000).optional(),
});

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

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const result = await respondToProof({
      admin,
      orderId,
      proofId: parsed.data.proofId,
      userId: user.id,
      action: parsed.data.action,
      comment: parsed.data.comment,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const msg = (e as Error).message || "Could not update proof";
    const status = msg === "Forbidden" ? 403 : msg.endsWith("not found") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
