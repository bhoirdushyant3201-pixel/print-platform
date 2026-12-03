// src/app/products/[slug]/page.tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProductBundle } from "@/lib/catalogue";
import Calculator from "./Calculator";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const bundle = await getProductBundle(supabase, slug);
  if (!bundle) notFound();

  const { product, pricing, tiers } = bundle;

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <Link href="/" className="text-sm text-neutral-500 hover:text-neutral-900">
        ← All divisions
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">{product.name}</h1>
      {product.description && <p className="mt-2 max-w-2xl text-neutral-600">{product.description}</p>}
      <div className="mt-8">
        <Calculator pricing={pricing} tiers={tiers} />
      </div>
    </main>
  );
}
