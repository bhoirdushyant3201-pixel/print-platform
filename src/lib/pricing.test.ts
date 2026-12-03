// src/lib/pricing.test.ts  (REPLACES the earlier version)
import { describe, it, expect } from "vitest";
import { calcPrice, type Pricing, type Tier } from "./pricing";

const pricing: Pricing = {
  base_price: 2,
  price_per_cm2: 0.05,
  vat_rate: 20,
  material_multipliers: { vinyl: 1, acrylic: 1.5 },
  param_schema: {
    width_mm: { min: 10, max: 1000 },
    height_mm: { min: 10, max: 1000 },
    quantity: { min: 1, max: 10000 },
    csv_merge: true, // extra keys must be tolerated
  },
};

const tiers: Tier[] = [
  { min_qty: 10, discount_pct: 5 },
  { min_qty: 50, discount_pct: 10 },
  { min_qty: 100, discount_pct: 15 },
];

// 100mm x 50mm = 50 cm² -> unit = (2 + 50*0.05) = 4.50 for vinyl
const base = { w: 100, h: 50, material: "vinyl", qty: 1 };

describe("calcPrice", () => {
  it("prices a single unit with VAT split", () => {
    const r = calcPrice(pricing, tiers, base);
    expect(r.unit).toBe(4.5);
    expect(r.discountPct).toBe(0);
    expect(r.total).toBe(4.5);
    expect(r.vat).toBe(0.75);
    expect(r.net).toBe(3.75);
  });

  it("applies the material multiplier", () => {
    const r = calcPrice(pricing, tiers, { ...base, material: "acrylic" });
    expect(r.unit).toBe(6.75);
    expect(r.total).toBe(6.75);
  });

  it("applies no discount just below the first tier", () => {
    const r = calcPrice(pricing, tiers, { ...base, qty: 9 });
    expect(r.discountPct).toBe(0);
    expect(r.total).toBe(40.5);
  });

  it("applies the correct volume tier at the boundary and above", () => {
    expect(calcPrice(pricing, tiers, { ...base, qty: 10 }).total).toBe(42.75);
    expect(calcPrice(pricing, tiers, { ...base, qty: 50 }).total).toBe(202.5);
    expect(calcPrice(pricing, tiers, { ...base, qty: 100 }).discountPct).toBe(15);
    expect(calcPrice(pricing, tiers, { ...base, qty: 100 }).total).toBe(382.5);
  });

  it("rejects an invalid material", () => {
    expect(() => calcPrice(pricing, tiers, { ...base, material: "gold" })).toThrow("Invalid material");
  });

  it("rejects out-of-range dimensions and bad quantities", () => {
    expect(() => calcPrice(pricing, tiers, { ...base, w: 5 })).toThrow(/Width/);
    expect(() => calcPrice(pricing, tiers, { ...base, h: 5000 })).toThrow(/Height/);
    expect(() => calcPrice(pricing, tiers, { ...base, qty: 0 })).toThrow();
    expect(() => calcPrice(pricing, tiers, { ...base, qty: 2.5 })).toThrow(/whole number/);
  });

  it("accepts numeric strings from Postgres numeric columns", () => {
    const p = { ...pricing, base_price: "2.00", price_per_cm2: "0.05", vat_rate: "20.00" };
    const t = [{ min_qty: 10, discount_pct: "5.00" }];
    expect(calcPrice(p, t, { ...base, qty: 10 }).total).toBe(42.75);
  });
});
