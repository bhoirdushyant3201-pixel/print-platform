// src/lib/pricing.ts
// The ONE pricing function. Used by the browser calculator, /api/price and /api/checkout.
// Assumptions: GBP, prices are VAT-inclusive, area is in cm² (mm * mm / 100).

type Num = number | string;

export type Range = { min: number; max: number };

// Matches products.param_schema in the database. Extra keys (csv_merge etc.) are allowed and ignored here.
export type ParamSchema = {
  width_mm?: Range;
  height_mm?: Range;
  quantity?: Range;
  [key: string]: unknown;
};

export type Pricing = {
  base_price: Num;
  price_per_cm2: Num;
  vat_rate: Num; // percent, e.g. 20
  material_multipliers: Record<string, number>;
  param_schema?: ParamSchema | null;
    currency?: string;
};

export type Tier = { min_qty: number; discount_pct: Num };

export type PriceInput = { w: number; h: number; material: string; qty: number };

export type PriceResult = {
  unit: number;
  unitExact: number;
  discountPct: number;
  discountAmount: number;
  total: number;
  vat: number;
  net: number;
  currency: string;
};

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function checkRange(name: string, value: number, r?: Range) {
  if (!r || typeof r.min !== "number" || typeof r.max !== "number") return;
  if (value < r.min || value > r.max) {
    throw new Error(`${name} must be between ${r.min} and ${r.max}`);
  }
}

const LABELS: Record<string, string> = { w: "Width", h: "Height", qty: "Quantity" };

export function validateInput(p: Pricing, i: PriceInput) {
  for (const [k, v] of Object.entries({ w: i.w, h: i.h, qty: i.qty })) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      throw new Error(`Enter a valid ${LABELS[k].toLowerCase()}`);
    }
  }
  if (!Number.isInteger(i.qty)) throw new Error("Quantity must be a whole number");
  if (!Object.prototype.hasOwnProperty.call(p.material_multipliers, i.material)) {
    throw new Error("Invalid material");
  }
  const s = p.param_schema ?? undefined;
  checkRange("Width (mm)", i.w, s?.width_mm);
  checkRange("Height (mm)", i.h, s?.height_mm);
  checkRange("Quantity", i.qty, s?.quantity);
}

export function calcPrice(p: Pricing, tiers: Tier[], i: PriceInput): PriceResult {
  validateInput(p, i);

  const area = (i.w * i.h) / 100; // cm²
  const mult = p.material_multipliers[i.material];
  const unitExact = (Number(p.base_price) + area * Number(p.price_per_cm2)) * mult;
  const unit = round2(unitExact);
  const disc = Math.max(
    0,
    ...tiers.filter((t) => t.min_qty <= i.qty).map((t) => Number(t.discount_pct))
  );

    const total = round2(unitExact * i.qty * (1 - disc / 100));
  const vatRate = Number(p.vat_rate);
  const vat = round2(total - total / (1 + vatRate / 100));

  const gross = round2(unitExact * i.qty);
  return {
    unit,
    unitExact,
    discountPct: disc,
    discountAmount: round2(gross - total),
    total,
    vat,
    net: round2(total - vat),
    currency: p.currency ?? "GBP",
  };
}