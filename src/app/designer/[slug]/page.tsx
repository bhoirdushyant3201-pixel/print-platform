import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import DesignerLoader from "@/components/designer/DesignerLoader";
import type { Placeholder, PrintArea, TemplateData } from "@/lib/designer";

export default async function DesignerPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { supabase } = await requireUser(`/designer/${slug}`);

  const { data: product } = await supabase
    .from("products")
    .select("id, slug, name")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  if (!product) notFound();

  const { data: row } = await supabase
    .from("templates")
    .select("id, name, width_mm, height_mm, bleed_mm, dpi, print_area, placeholders")
    .eq("product_id", product.id)
    .eq("active", true)
    .order("name")
    .limit(1)
    .maybeSingle();
  if (!row) notFound();

  const template: TemplateData = {
    id: row.id,
    name: row.name,
    widthMm: Number(row.width_mm),
    heightMm: Number(row.height_mm),
    bleedMm: Number(row.bleed_mm),
    dpi: Number(row.dpi),
    printArea: row.print_area as PrintArea,
    placeholders: row.placeholders as Placeholder[],
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link href={`/products/${slug}`} className="text-sm text-neutral-500 hover:text-neutral-900">
        ← Back to calculator
      </Link>
      <h1 className="mt-3 mb-6 text-3xl font-semibold tracking-tight">
        Design your {product.name.toLowerCase()}
      </h1>
      <DesignerLoader productName={product.name} template={template} />
    </main>
  );
}
