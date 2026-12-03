import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProductBundle } from "@/lib/catalogue";
import FadeIn from "@/components/FadeIn";
import Calculator from "./Calculator";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const bundle = await getProductBundle(supabase, slug);
  if (!bundle) notFound();

  const { product, pricing, tiers } = bundle;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/" className="text-sm text-muted transition hover:text-foreground">
        ← All divisions
      </Link>
      <FadeIn>
        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">{product.name}</h1>
        {product.description && <p className="mt-2 max-w-2xl text-muted">{product.description}</p>}
      </FadeIn>
      <FadeIn delay={0.1} className="mt-8">
        <Calculator pricing={pricing} tiers={tiers} />
      </FadeIn>
    </main>
  );
}
