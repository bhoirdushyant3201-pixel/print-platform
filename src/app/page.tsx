import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import FadeIn from "@/components/FadeIn";

type Division = {
  slug: string;
  name: string;
  products: { slug: string; name: string; description: string | null }[];
};

export default async function Home() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("divisions")
    .select("slug, name, sort_order, products(slug, name, description)")
    .eq("active", true)
    .order("sort_order");

  const divisions = (data ?? []) as unknown as Division[];

  const tile =
    "group flex h-full min-h-44 flex-col rounded-lg border border-border bg-surface p-6 transition hover:border-accent hover:shadow-[4px_4px_0_0_var(--accent)]";

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
      <FadeIn>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Boutique industrial print</p>
        <h1 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-6xl">
          Print, cut &amp; engrave
          <br />
          to spec.
        </h1>
        <p className="mt-4 max-w-xl text-muted">Choose a division to configure, price and design your order.</p>
      </FadeIn>

      {error && <p className="mt-6 text-sm text-red-600">{error.message}</p>}

      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {divisions.map((d, i) => {
          const product = d.products?.[0];
          const body = (
            <>
              <span className="font-display text-sm text-muted">{String(i + 1).padStart(2, "0")}</span>
              <h2 className="mt-2 font-display text-xl font-semibold">{d.name}</h2>
              <p className="mt-2 text-sm text-muted">{product?.description ?? product?.name ?? "Coming soon"}</p>
              <span className="mt-auto pt-6 text-sm font-medium text-accent">Configure →</span>
            </>
          );
          return (
            <FadeIn key={d.slug} delay={0.1 + i * 0.06} className="h-full">
              {product ? (
                <Link href={`/products/${product.slug}`} className={tile}>
                  {body}
                </Link>
              ) : (
                <div className={tile}>{body}</div>
              )}
            </FadeIn>
          );
        })}
      </div>
    </main>
  );
}
