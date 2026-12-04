import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type Pricing = {
  base_price: number | string;
  price_per_cm2: number | string;
  vat_rate: number | string;
  material_multipliers: Record<string, number>;
};
type Product = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  product_pricing: Pricing | Pricing[] | null;
  templates: { id: string; name: string; width_mm: number | string; height_mm: number | string; active: boolean }[] | null;
};

async function toggleActive(formData: FormData) {
  "use server";
  await requireAdmin();
  const id = String(formData.get("id"));
  const isActive = formData.get("active") === "true";
  await createAdminClient().from("products").update({ active: !isActive }).eq("id", id);
  revalidatePath("/admin/products");
}

async function savePricing(formData: FormData) {
  "use server";
  await requireAdmin();
  const productId = String(formData.get("product_id"));
  const base = Number(formData.get("base_price"));
  const perCm2 = Number(formData.get("price_per_cm2"));
  if (!Number.isFinite(base) || base < 0 || !Number.isFinite(perCm2) || perCm2 < 0) return;
  await createAdminClient()
    .from("product_pricing")
    .update({ base_price: base, price_per_cm2: perCm2 })
    .eq("product_id", productId);
  revalidatePath("/admin/products");
}

export default async function AdminProducts() {
  await requireAdmin();
  const { data } = await createAdminClient()
    .from("products")
    .select(
      "id, name, slug, active, product_pricing(base_price, price_per_cm2, vat_rate, material_multipliers), templates(id, name, width_mm, height_mm, active)"
    )
    .order("name");
  const products = (data ?? []) as unknown as Product[];

  const field = "w-24 rounded-md border border-border bg-background px-2 py-1 text-sm";

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/admin" className="text-sm text-muted hover:text-foreground">
        ← Admin console
      </Link>
      <p className="mt-4 text-xs font-medium uppercase tracking-[0.2em] text-accent">Catalogue</p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Products &amp; templates</h1>
      <p className="mt-1 text-sm text-muted">
        One flexible product per division. Sizes and materials are parameters, so there is no SKU per size.
      </p>

      <div className="mt-8 space-y-4">
        {products.map((p) => {
          const pr = Array.isArray(p.product_pricing) ? p.product_pricing[0] : p.product_pricing;
          return (
            <section key={p.id} className="min-w-0 rounded-lg border border-border bg-surface p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold">
                    {p.name}{" "}
                    <span
                      className={`ml-1 rounded px-2 py-0.5 text-xs font-medium ${
                        p.active ? "bg-green-100 text-green-900" : "bg-neutral-200 text-neutral-700"
                      }`}
                    >
                      {p.active ? "Active" : "Inactive"}
                    </span>
                  </h2>
                  <p className="text-xs text-muted">/{p.slug}</p>
                </div>
                <form action={toggleActive}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="active" value={String(p.active)} />
                  <button
                    type="submit"
                    className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-background"
                  >
                    {p.active ? "Deactivate" : "Activate"}
                  </button>
                </form>
              </div>

              {pr && (
                <form action={savePricing} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
                  <input type="hidden" name="product_id" value={p.id} />
                  <label>
                    <span className="mb-1 block text-xs text-muted">Base price (£)</span>
                    <input name="base_price" type="number" step="0.01" min="0" defaultValue={Number(pr.base_price)} className={field} />
                  </label>
                  <label>
                    <span className="mb-1 block text-xs text-muted">Per cm² (£)</span>
                    <input name="price_per_cm2" type="number" step="0.0001" min="0" defaultValue={Number(pr.price_per_cm2)} className={field} />
                  </label>
                  <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90">
                    Save pricing
                  </button>
                  <p className="text-xs text-muted">
                    VAT {Number(pr.vat_rate)}% · materials:{" "}
                    {Object.entries(pr.material_multipliers ?? {})
                      .map(([m, x]) => `${m} ×${x}`)
                      .join(", ")}
                  </p>
                </form>
              )}

              <div className="mt-4 text-sm">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Templates</p>
                {(p.templates ?? []).length === 0 ? (
                  <p className="mt-1 text-muted">No templates.</p>
                ) : (
                  <ul className="mt-1 divide-y divide-border">
                    {p.templates!.map((t) => (
                      <li key={t.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>
                          {t.name} · {Number(t.width_mm)}×{Number(t.height_mm)} mm
                        </span>
                        <span className="text-xs text-muted">{t.active ? "active" : "inactive"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}