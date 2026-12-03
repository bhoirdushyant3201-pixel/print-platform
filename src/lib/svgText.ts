import fs from "node:fs";
import path from "node:path";
import opentype from "opentype.js";

let cachedFont: opentype.Font | null = null;

function getFont(): opentype.Font {
  if (cachedFont) return cachedFont;
  const fontPath = path.join(process.cwd(), "src", "lib", "fonts", "Geist-Regular.ttf");
  const buf = fs.readFileSync(fontPath);
  cachedFont = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  return cachedFont;
}

export function renderTextPath(opts: {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fill: string;
  anchor?: "start" | "middle" | "end";
}): string {
  if (!opts.text) return "";
  const font = getFont();
  const width = font.getAdvanceWidth(opts.text, opts.fontSize);
  let drawX = opts.x;
  if (opts.anchor === "middle") drawX -= width / 2;
  else if (opts.anchor === "end") drawX -= width;

  const d = font.getPath(opts.text, drawX, opts.y, opts.fontSize).toPathData(2);
  if (!d) return "";
  return `<path d="${d}" fill="${opts.fill}" />`;
}

export function renderMultilineTextPaths(opts: {
  lines: string[];
  x: number;
  y: number;
  fontSize: number;
  lineHeight: number;
  fill: string;
  rotation?: number;
}): string {
  const paths = opts.lines
    .map((line, idx) =>
      renderTextPath({
        text: line,
        x: opts.x,
        y: opts.y + opts.fontSize * 0.88 + idx * opts.lineHeight,
        fontSize: opts.fontSize,
        fill: opts.fill,
      })
    )
    .filter(Boolean)
    .join("");

  if (!paths) return "";
  const rot = opts.rotation ?? 0;
  if (rot !== 0) {
    return `<g transform="rotate(${rot.toFixed(2)} ${opts.x.toFixed(2)} ${opts.y.toFixed(2)})">${paths}</g>`;
  }
  return paths;
}
