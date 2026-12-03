// src/app/page.tsx  (REPLACES the connection test)
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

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

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <h1 className="text-4xl font-semibold tracking-tight">Print platform</h1>
      <p className="mt-2 max-w-xl text-neutral-600">
        Choose a division to configure, price and design your order.
      </p>

      {error && <p className="mt-6 text-sm text-red-600">{error.message}</p>}

      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {divisions.map((d) => {
          const product = d.products?.[0];
          const body = (
            <>
              <h2 className="text-xl font-semibold">{d.name}</h2>
              <p className="mt-2 text-sm text-neutral-600">
                {product?.description ?? product?.name ?? "Coming soon"}
              </p>
              <span className="mt-6 inline-block text-sm font-medium">Configure →</span>
            </>
          );
          const cls =
            "flex min-h-40 flex-col rounded-xl border border-neutral-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-neutral-900";
          return product ? (
            <Link key={d.slug} href={`/products/${product.slug}`} className={cls}>
              {body}
            </Link>
          ) : (
            <div key={d.slug} className={cls}>
              {body}
            </div>
          );
        })}
      </div>
    </main>
  );
}
