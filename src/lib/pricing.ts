// src/lib/pricing.ts
// The ONE pricing function. Used by the browser calculator, /api/price and /api/checkout.
// Assumptions: GBP, prices are VAT-inclusive, area is in cm² (mm * mm / 100).

type Num = number | string;

export type Range = { min: number; max: number };

// Adjust the keys here if your products.param_schema uses different names.
export type ParamSchema = {
  width?: Range;    // mm
  height?: Range;   // mm
  quantity?: Range; // units
};

export type Pricing = {
  base_price: Num;
  price_per_cm2: Num;
  vat_rate: Num; // percent, e.g. 20
  material_multipliers: Record<string, number>;
  param_schema?: ParamSchema | null;
};

export type Tier = { min_qty: number; discount_pct: Num };

export type PriceInput = { w: number; h: number; material: string; qty: number };

export type PriceResult = {
  unit: number;
  discountPct: number;
  total: number;
  vat: number;
  net: number;
};

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function checkRange(name: string, value: number, r?: Range) {
  if (!r) return;
  if (value < r.min || value > r.max) {
    throw new Error(`${name} must be between ${r.min} and ${r.max}`);
  }
}

export function validateInput(p: Pricing, i: PriceInput) {
  for (const [k, v] of Object.entries({ w: i.w, h: i.h, qty: i.qty })) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      throw new Error(`Invalid ${k}`);
    }
  }
  if (!Number.isInteger(i.qty)) throw new Error("Quantity must be a whole number");
  if (!Object.prototype.hasOwnProperty.call(p.material_multipliers, i.material)) {
    throw new Error("Invalid material");
  }
  const s = p.param_schema ?? undefined;
  checkRange("Width", i.w, s?.width);
  checkRange("Height", i.h, s?.height);
  checkRange("Quantity", i.qty, s?.quantity);
}

export function calcPrice(p: Pricing, tiers: Tier[], i: PriceInput): PriceResult {
  validateInput(p, i);

  const area = (i.w * i.h) / 100; // cm²
  const mult = p.material_multipliers[i.material];
  const unit = (Number(p.base_price) + area * Number(p.price_per_cm2)) * mult;

  const disc = Math.max(
    0,
    ...tiers.filter((t) => t.min_qty <= i.qty).map((t) => Number(t.discount_pct))
  );

  const total = round2(unit * i.qty * (1 - disc / 100));
  const vatRate = Number(p.vat_rate);
  const vat = round2(total - total / (1 + vatRate / 100));

  return {
    unit: round2(unit),
    discountPct: disc,
    total,
    vat,
    net: round2(total - vat),
  };
}
