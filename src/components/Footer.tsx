import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function Footer() {
  // Only public catalogue fields are read here.
  const { data: products } = await createAdminClient()
    .from("products")
    .select("name, slug")
    .eq("active", true)
    .order("name");

  const link = "text-sm text-neutral-400 transition hover:text-white";
  const heading = "text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500";

  return (
    <footer className="mt-16 border-t-4 border-accent bg-neutral-900 text-neutral-300 print:hidden">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <p className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-white">
            <span className="inline-block h-4 w-4 bg-accent" aria-hidden />
            PRINT/PLATFORM
          </p>
          <p className="mt-3 max-w-sm text-sm text-neutral-400">
            Print, cut and engrave to spec. Configure, price, design and approve your order online.
          </p>
        </div>

        <nav aria-label="Products">
          <h2 className={heading}>Products</h2>
          <ul className="mt-4 space-y-2">
            {(products ?? []).map((p) => (
              <li key={p.slug}>
                <Link href={`/products/${p.slug}`} className={link}>
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Explore">
          <h2 className={heading}>Explore</h2>
          <ul className="mt-4 space-y-2">
            <li>
              <Link href="/" className={link}>Home</Link>
            </li>
            <li>
              <Link href="/gallery" className={link}>Gallery</Link>
            </li>
            <li>
              <Link href="/dashboard" className={link}>My dashboard</Link>
            </li>
          </ul>
        </nav>
      </div>

      <div className="border-t border-neutral-800">
        <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-neutral-500 sm:px-6">
          © {new Date().getFullYear()} Print Platform. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
