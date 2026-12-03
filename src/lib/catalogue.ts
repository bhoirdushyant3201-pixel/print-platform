// src/lib/catalogue.ts
// Server-side helper: loads a product with its pricing rules and volume tiers.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pricing, Tier } from "./pricing";

export async function getProductBundle(supabase: SupabaseClient, slug: string) {
  const { data: product } = await supabase
    .from("products")
    .select("id, slug, name, description, param_schema, division_id")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  if (!product) return null;

  const [{ data: pricingRow }, { data: tierRows }] = await Promise.all([
    supabase.from("product_pricing").select("*").eq("product_id", product.id).maybeSingle(),
    supabase.from("volume_tiers").select("min_qty, discount_pct").eq("product_id", product.id).order("min_qty"),
  ]);
  if (!pricingRow) return null;

  const pricing = { ...pricingRow, param_schema: product.param_schema } as Pricing;
  const tiers = (tierRows ?? []) as Tier[];
  return { product, pricing, tiers };
}
