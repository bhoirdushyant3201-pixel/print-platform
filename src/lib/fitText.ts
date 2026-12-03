// Shared text fitting. Pure maths with no DOM access, so the browser (real
// canvas measurements) and the server (approximation) run the same function.
// Units: box sizes in mm, font sizes and tracking in pt.

export const PT_TO_MM = 25.4 / 72;
export const LINE_HEIGHT = 1.15;

/** Width of a line of text in em, i.e. its width at font size 1. */
export type MeasureEm = (line: string, fontFamily: string) => number;

export type FitOptions = {
  minFont: number;
  maxFont: number;
  tracking?: number;
  shrinkToFit?: boolean;
};

export type TextLayout = {
  lines: string[];
  fontSize: number; // pt
  width: number; // mm, widest line
  height: number; // mm
  fits: boolean;
};

/** Rough fallback for environments without a canvas (server). */
export const approxMeasureEm: MeasureEm = (line) => line.length * 0.55;

const EPS = 1e-6;

function lineWidthMm(
  line: string,
  fontMm: number,
  trackingMm: number,
  family: string,
  measure: MeasureEm,
) {
  return measure(line, family) * fontMm + trackingMm * line.length;
}

function wrap(
  text: string,
  maxWidthMm: number,
  fontMm: number,
  trackingMm: number,
  family: string,
  measure: MeasureEm,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${current} ${word}`;
      if (lineWidthMm(candidate, fontMm, trackingMm, family, measure) <= maxWidthMm + EPS) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
}

/** Lay text out at a fixed font size. Pass Infinity as boxH for auto height. */
export function layoutText(
  text: string,
  boxW: number,
  boxH: number,
  fontPt: number,
  tracking: number,
  family: string,
  measure: MeasureEm,
): TextLayout {
  const fontMm = fontPt * PT_TO_MM;
  const trackingMm = tracking * PT_TO_MM;
  const lines = wrap(text, boxW, fontMm, trackingMm, family, measure);
  const width = Math.max(0, ...lines.map((l) => lineWidthMm(l, fontMm, trackingMm, family, measure)));
  const height = lines.length * fontMm * LINE_HEIGHT;
  return {
    lines,
    fontSize: fontPt,
    width,
    height,
    fits: width <= boxW + EPS && height <= boxH + EPS,
  };
}

/**
 * Largest font size between minFont and maxFont at which the text fits the
 * box. If it does not fit even at minFont, returns minFont with fits=false.
 */
export function fitText(
  text: string,
  box: { w: number; h: number },
  opts: FitOptions,
  family: string,
  measure: MeasureEm,
): TextLayout {
  const tracking = opts.tracking ?? 0;
  const at = (pt: number) => layoutText(text, box.w, box.h, pt, tracking, family, measure);

  if (opts.shrinkToFit === false) return at(opts.maxFont);

  const atMax = at(opts.maxFont);
  if (atMax.fits) return atMax;

  const atMin = at(opts.minFont);
  if (!atMin.fits) return atMin;

  let lo = opts.minFont; // fits
  let hi = opts.maxFont; // does not fit
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid).fits) lo = mid;
    else hi = mid;
  }
  const rounded = Math.max(opts.minFont, Math.floor(lo * 10) / 10);
  const result = at(rounded);
  return result.fits ? result : at(lo);
}
