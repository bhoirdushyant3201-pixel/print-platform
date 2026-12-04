// src/app/products/[slug]/Calculator.tsx
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { calcPrice, type Pricing, type Tier } from "@/lib/pricing";

const gbp = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
});

export default function Calculator({
  pricing,
  tiers,
}: {
  pricing: Pricing;
  tiers: Tier[];
}) {
  const s = pricing.param_schema ?? {};
  const materials = Object.keys(pricing.material_multipliers);
  const pathname = usePathname();
  const designerHref = pathname.replace("/products/", "/designer/");
  const checkoutBase = pathname.replace("/products/", "/checkout/");

  const [w, setW] = useState(String(s.width_mm?.min ?? 100));
  const [h, setH] = useState(String(s.height_mm?.min ?? 100));
  const [material, setMaterial] = useState(materials[0] ?? "");
  const [qty, setQty] = useState("1");

  const result = useMemo(() => {
    try {
      return {
        ok: true as const,
        r: calcPrice(pricing, tiers, {
          w: Number(w),
          h: Number(h),
          material,
          qty: Number(qty),
        }),
      };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [pricing, tiers, w, h, material, qty]);

  // Orientation is derived from the dimensions: wider than tall = landscape.
  const orientation = Number(w) >= Number(h) ? "Landscape" : "Portrait";

  const field =
    "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900";
  const label =
    "mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-500";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={label}>
              Width (mm)
              {s.width_mm ? ` · ${s.width_mm.min}–${s.width_mm.max}` : ""}
            </label>
            <input
              className={field}
              inputMode="decimal"
              value={w}
              onChange={(e) => setW(e.target.value)}
            />
          </div>
          <div>
            <label className={label}>
              Height (mm)
              {s.height_mm ? ` · ${s.height_mm.min}–${s.height_mm.max}` : ""}
            </label>
            <input
              className={field}
              inputMode="decimal"
              value={h}
              onChange={(e) => setH(e.target.value)}
            />
          </div>
        </div>

        {/* Orientation: swaps width and height. Validation still applies. */}
        <div className="flex items-center justify-between rounded-md border border-neutral-200 px-3 py-2 text-sm">
          <span className="text-neutral-600">
            Orientation: <strong className="text-neutral-900">{orientation}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setW(h);
              setH(w);
            }}
            className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:bg-neutral-100"
          >
            Rotate 90°
          </button>
        </div>

        <div>
          <label className={label}>Material</label>
          <select
            className={field}
            value={material}
            onChange={(e) => setMaterial(e.target.value)}
          >
            {materials.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>Quantity</label>
          <input
            className={field}
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </div>

        {tiers.length > 0 && (
          <div className="rounded-md border border-neutral-200 p-3 text-sm text-neutral-600">
            <p className="mb-1 font-medium text-neutral-800">
              Volume discounts
            </p>
            <ul>
              {tiers.map((t) => (
                <li key={t.min_qty}>
                  {t.min_qty}+ units: {Number(t.discount_pct)}% off
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="min-w-0 rounded-xl border border-neutral-200 bg-neutral-50 p-6">
        {result.ok ? (
          <dl className="grid gap-3 text-sm">
            <Row k="Unit price (before discount)" v={gbp.format(result.r.unit)} />
            <Row k="Volume discount" v={`${result.r.discountPct}%`} />
            {result.r.discountPct > 0 && (
              <Row k="You save" v={gbp.format(result.r.discountAmount)} />
            )}
            <Row k="Net" v={gbp.format(result.r.net)} />
            <Row
              k={`VAT (${Number(pricing.vat_rate)}%)`}
              v={gbp.format(result.r.vat)}
            />
            <div className="mt-2 flex items-baseline justify-between border-t border-neutral-300 pt-4">
              <dt className="font-medium">Total (inc. VAT)</dt>
              <dd className="text-3xl font-semibold">
                {gbp.format(result.r.total)}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-red-600">{result.error}</p>
        )}

        <Link
          href={
            result.ok
              ? `${designerHref}?${new URLSearchParams({ w, h, material, qty }).toString()}`
              : designerHref
          }
          className="mt-6 block w-full rounded-md bg-orange-600 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-orange-700"
        >
          Design &amp; order
        </Link>

        {result.ok && (
          <Link
            href={`${checkoutBase}?${new URLSearchParams({ w, h, material, qty }).toString()}`}
            className="mt-3 block w-full rounded-md border border-neutral-400 px-4 py-3 text-center text-sm font-semibold text-neutral-800 hover:bg-neutral-100"
          >
            Buy now (no custom design)
          </Link>
        )}
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-neutral-600">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}