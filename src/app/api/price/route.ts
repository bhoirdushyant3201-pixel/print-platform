// src/app/api/price/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getProductBundle } from "@/lib/catalogue";
import { calcPrice } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const Body = z.object({
  slug: z.string().min(1).max(100),
  w: z.number().positive(),
  h: z.number().positive(),
  material: z.string().min(1).max(50),
  qty: z.number().int().positive().max(100000),
});

export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.issues }, { status: 400 });
  }
  const { slug, ...input } = parsed.data;

  const supabase = await createClient();
  const bundle = await getProductBundle(supabase, slug);
  if (!bundle) return NextResponse.json({ error: "Product not found" }, { status: 404 });

  try {
    const result = calcPrice(bundle.pricing, bundle.tiers, input);
    return NextResponse.json({ slug, currency: "GBP", ...result });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
