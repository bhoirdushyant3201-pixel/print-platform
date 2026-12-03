// Shared designer types and validation. Used by the editor and by the
// /api/designs route, so both enforce the same print-area rules.
// All coordinates are millimetres from the top-left of the trim edge
// (bleed extends to negative values). Font sizes are points.

export type PrintArea = { x: number; y: number; w: number; h: number };

export type Placeholder = {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minFont: number;
  maxFont: number;
  tracking: number;
  shrinkToFit: boolean;
};

export type TemplateData = {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  dpi: number;
  printArea: PrintArea;
  placeholders: Placeholder[];
};

export type TextObject = {
  id: string;
  type: "text";
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  fontSize: number;
  fontFamily: string;
  fill: string;
  placeholderKey?: string;
};

export type ImageObject = {
  id: string;
  type: "image";
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
};

export type DesignObject = TextObject | ImageObject;

export type CanvasDoc = {
  version: 1;
  templateId: string;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  objects: DesignObject[];
};

export const FONTS = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Courier New", value: '"Courier New", monospace' },
  { label: "Impact", value: "Impact, Haettenschweiler, sans-serif" },
] as const;

/** Axis-aligned bounds of a rectangle rotated about its top-left corner. */
export function rotatedBounds(x: number, y: number, w: number, h: number, rad: number) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const xs = [0, w, w, 0].map((px, i) => x + px * c - [0, 0, h, h][i] * s);
  const ys = [0, w, w, 0].map((px, i) => y + px * s + [0, 0, h, h][i] * c);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

const EPS = 0.01; // mm

function isNum(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

/**
 * Returns a list of problems (empty = valid). Checks geometry, limits and
 * template-field integrity. Exact text fit is measured in the browser.
 */
export function geometryIssues(
  objects: unknown[],
  area: PrintArea,
  placeholders: Placeholder[],
): string[] {
  const issues: string[] = [];

  objects.forEach((raw, i) => {
    const tag = `Object ${i + 1}`;
    if (!raw || typeof raw !== "object") {
      issues.push(`${tag} is invalid.`);
      return;
    }
    const o = raw as Record<string, unknown>;
    const { x, y, w, h, rotation } = o;

    if (
      !isNum(x, -1000, 1000) ||
      !isNum(y, -1000, 1000) ||
      !isNum(w, 0.1, 1000) ||
      !isNum(h, 0.1, 1000) ||
      !isNum(rotation, -360, 360)
    ) {
      issues.push(`${tag} has an invalid size or position.`);
      return;
    }

    const b = rotatedBounds(x, y, w, h, (rotation * Math.PI) / 180);
    if (
      b.minX < area.x - EPS ||
      b.minY < area.y - EPS ||
      b.maxX > area.x + area.w + EPS ||
      b.maxY > area.y + area.h + EPS
    ) {
      issues.push(`${tag} extends outside the print area.`);
    }

    if (o.type === "text") {
      if (typeof o.text !== "string" || o.text.length > 500) {
        issues.push(`${tag}: text is missing or longer than 500 characters.`);
      }
      if (!isNum(o.fontSize, 1, 400)) issues.push(`${tag}: invalid font size.`);
      if (!FONTS.some((f) => f.value === o.fontFamily)) issues.push(`${tag}: font not allowed.`);
      if (typeof o.fill !== "string" || !/^#[0-9a-f]{6}$/i.test(o.fill)) {
        issues.push(`${tag}: invalid colour.`);
      }
      if (o.placeholderKey !== undefined) {
        const ph = placeholders.find((p) => p.key === o.placeholderKey);
        if (!ph) {
          issues.push(`${tag}: unknown template field.`);
        } else {
          if (
            rotation !== 0 ||
            Math.abs(x - ph.x) > EPS ||
            Math.abs(y - ph.y) > EPS ||
            Math.abs(w - ph.w) > EPS ||
            Math.abs(h - ph.h) > EPS
          ) {
            issues.push(`Template field "${ph.key}" was moved or resized.`);
          }
          if (
            isNum(o.fontSize, 1, 400) &&
            (o.fontSize < ph.minFont - EPS || o.fontSize > ph.maxFont + EPS)
          ) {
            issues.push(`Template field "${ph.key}" is outside its allowed font range.`);
          }
        }
      }
    } else if (o.type === "image") {
      if (typeof o.src !== "string" || !o.src.startsWith("data:image/") || o.src.length > 1_600_000) {
        issues.push(`${tag}: image is missing or too large.`);
      }
    } else {
      issues.push(`${tag} has an unknown type.`);
    }
  });

  return issues;
}
