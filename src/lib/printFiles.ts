import type { SupabaseClient } from "@supabase/supabase-js";
import JSZip from "jszip";
import Papa from "papaparse";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { FONTS, type CanvasDoc, type DesignObject, type Placeholder, type TextObject } from "./designer";
import { LINE_HEIGHT, PT_TO_MM, fitText, layoutText } from "./fitText";
import { escapeXml, getOrderApprovalGate } from "./proofs";
import { measureTextEm, renderMultilineTextPaths, renderTextPath } from "./svgText";

export const PRINT_DPI = 300;
export const MAX_CSV_ROWS = 300;
export const MM_TO_PT = 72 / 25.4;

export type PrintFileKind = "pdf" | "png" | "csv_zip";

export type PrintFileRow = {
  id: string;
  order_id: string;
  order_item_id: string | null;
  kind: PrintFileKind;
  file_name: string;
  storage_path: string;
  created_at: string;
  signedUrl?: string | null;
};

export type ArtworkTemplate = {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  dpi: number;
  placeholders: Placeholder[];
};

export type ArtworkRenderInput = {
  productName: string;
  widthMm: number;
  heightMm: number;
  bleedMm?: number;
  dpi?: number;
  material: string;
  quantity: number;
  canvas?: CanvasDoc | null;
  placeholders?: Placeholder[];
};

type OrderItemJoin = {
  id: string;
  product_id: string;
  design_id: string | null;
  quantity: number;
  config: { name?: string; w?: number; h?: number; material?: string } | null;
};

function safeColor(c: string): string {
  return /^#[0-9a-f]{6}$/i.test(c) ? c : "#111111";
}

function safeToken(s: string, fallback: string): string {
  const cleaned = s
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

export function formatPrintFileName(params: {
  orderNumber: string;
  productSlug: string;
  date?: string;
  output: string;
  ext: string;
}): string {
  const orderToken = safeToken(params.orderNumber, "ORDER");
  const slugToken = safeToken(params.productSlug.toLowerCase(), "print");
  const dateToken = params.date ?? new Date().toISOString().slice(0, 10);
  const outToken = safeToken(params.output, "0001");
  const extToken = params.ext.replace(/^\./, "").toLowerCase();
  return `${orderToken}_${slugToken}_${dateToken}_${outToken}.${extToken}`;
}

export function parseAndValidateCsv(
  csvText: string,
  placeholders: Placeholder[]
): { headers: string[]; rows: Record<string, string>[] } {
  if (placeholders.length === 0) {
    throw new Error("This product template has no placeholder fields for CSV merge");
  }

  const clean = csvText.replace(/^\uFEFF/, "").trim();
  if (!clean) {
    throw new Error("CSV file is empty");
  }

  const parsed = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(`Invalid CSV: ${parsed.errors[0].message}`);
  }

  const headers = (parsed.meta.fields ?? []).map((h) => h.trim()).filter(Boolean);
  const required = placeholders.map((p) => p.key);
  const missing = required.filter((k) => !headers.includes(k));
  if (missing.length > 0) {
    throw new Error(
      `Missing CSV header(s): ${missing.join(", ")}. Expected columns: ${required.join(", ")}`
    );
  }

  const rows = parsed.data
    .map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k.trim(), String(v ?? "").trim()])
      )
    )
    .filter((r) => Object.values(r).some((v) => v.length > 0));
  if (rows.length === 0) {
    throw new Error("CSV contains headers but no data rows");
  }
  if (rows.length > MAX_CSV_ROWS) {
    throw new Error(`CSV exceeds the ${MAX_CSV_ROWS}-row per-run limit (${rows.length} rows provided)`);
  }

  return { headers, rows };
}

export function applyRowToCanvas(params: {
  canvas: CanvasDoc | null;
  template: ArtworkTemplate;
  row: Record<string, string>;
}): CanvasDoc {
  const { canvas, template, row } = params;
  const baseObjects: DesignObject[] = canvas?.objects ? canvas.objects.map((o) => ({ ...o })) : [];

  for (const ph of template.placeholders) {
    const rawValue = String(row[ph.key] ?? "").trim();
    const existingIdx = baseObjects.findIndex(
      (o): o is TextObject => o.type === "text" && o.placeholderKey === ph.key
    );
    const family =
      existingIdx >= 0
        ? (baseObjects[existingIdx] as TextObject).fontFamily
        : FONTS[0].value;
    const fill =
      existingIdx >= 0 ? (baseObjects[existingIdx] as TextObject).fill : "#111111";

    const layout = fitText(rawValue, { w: ph.w, h: ph.h }, ph, family, measureTextEm);
    const nextTextObj: TextObject = {
      id: existingIdx >= 0 ? baseObjects[existingIdx].id : `ph-${ph.key}`,
      type: "text",
      text: layout.lines.join("\n"),
      x: ph.x,
      y: ph.y,
      w: ph.w,
      h: ph.h,
      rotation: 0,
      fontSize: layout.fontSize,
      fontFamily: family,
      fill,
      placeholderKey: ph.key,
    };

    if (existingIdx >= 0) {
      baseObjects[existingIdx] = nextTextObj;
    } else {
      baseObjects.push(nextTextObj);
    }
  }

  return {
    version: 1,
    templateId: canvas?.templateId ?? template.id,
    widthMm: canvas?.widthMm ?? template.widthMm,
    heightMm: canvas?.heightMm ?? template.heightMm,
    bleedMm: canvas?.bleedMm ?? template.bleedMm,
    objects: baseObjects,
  };
}

function renderArtworkObjectSvg(
  o: DesignObject,
  toPx: (mm: number) => number,
  ox: number,
  oy: number,
  placeholders?: Placeholder[]
): string {
  const x = ox + toPx(o.x);
  const y = oy + toPx(o.y);
  const w = toPx(o.w);
  const h = toPx(o.h);
  const rot = Number.isFinite(o.rotation) ? o.rotation : 0;

  if (o.type === "image") {
    if (!o.src.startsWith("data:image/")) return "";
    const transform = rot !== 0 ? ` transform="rotate(${rot.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})"` : "";
    return `<image href="${escapeXml(o.src)}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none"${transform} />`;
  }

  const ph = o.placeholderKey ? placeholders?.find((p) => p.key === o.placeholderKey) : undefined;
  const layout = ph
    ? fitText(o.text || "", { w: ph.w, h: ph.h }, ph, o.fontFamily, measureTextEm)
    : layoutText(o.text || "", Math.max(1, o.w), Infinity, o.fontSize, 0, o.fontFamily, measureTextEm);

    const fontSizePx = Math.max(4, toPx(layout.fontSize * PT_TO_MM));
  const lineHeightPx = fontSizePx * LINE_HEIGHT;

  // Template fields are centred in their box in the designer
  // (horizontal centre, vertical middle), so the print file must match.
  if (ph) {
    const blockH = layout.lines.length * lineHeightPx;
    const startY = y + (h - blockH) / 2;
    return layout.lines
      .map((line, i) =>
        renderTextPath({
          text: line,
          x: x + w / 2,
          y: startY + fontSizePx * 0.88 + i * lineHeightPx,
          fontSize: fontSizePx,
          fill: safeColor(o.fill),
          anchor: "middle",
        })
      )
      .join("\n  ");
  }

  return renderMultilineTextPaths({
    lines: layout.lines,
    x,
    y,
    fontSize: fontSizePx,
    lineHeight: lineHeightPx,
    fill: safeColor(o.fill),
    rotation: rot,
  });
}

/** Builds a pure print-ready SVG (no proof chrome or guide lines) at full bleed size. */
export function buildArtworkSvg(input: ArtworkRenderInput): {
  svg: string;
  totalWidthMm: number;
  totalHeightMm: number;
  dpi: number;
  widthPx: number;
  heightPx: number;
} {
  const dpi = input.dpi ?? PRINT_DPI;
  const bleedMm = input.bleedMm ?? input.canvas?.bleedMm ?? 3;
  const trimW = input.canvas?.widthMm ?? Math.max(10, input.widthMm);
  const trimH = input.canvas?.heightMm ?? Math.max(10, input.heightMm);
  const totalWidthMm = trimW + bleedMm * 2;
  const totalHeightMm = trimH + bleedMm * 2;

  const pxPerMm = dpi / 25.4;
  const toPx = (mm: number) => mm * pxPerMm;
  const widthPx = Math.max(1, Math.round(toPx(totalWidthMm)));
  const heightPx = Math.max(1, Math.round(toPx(totalHeightMm)));

  const trimX = toPx(bleedMm);
  const trimY = toPx(bleedMm);
  const trimPxW = toPx(trimW);
  const trimPxH = toPx(trimH);

  const artworkSvg = input.canvas?.objects?.length
    ? input.canvas.objects
        .map((o) => renderArtworkObjectSvg(o, toPx, trimX, trimY, input.placeholders))
        .join("\n  ")
    : (() => {
        const boxW = Math.max(6, trimW - 4);
        const titleFit = fitText(
          input.productName,
          { w: boxW, h: Math.max(4, trimH * 0.45) },
          { minFont: 4, maxFont: 28, shrinkToFit: true },
          FONTS[0].value,
          measureTextEm
        );
        const specText = `${trimW}x${trimH} mm · ${input.material} · Qty ${input.quantity}`;
        const specFit = fitText(
          specText,
          { w: boxW, h: Math.max(4, trimH * 0.35) },
          { minFont: 3.5, maxFont: 14, shrinkToFit: true },
          FONTS[0].value,
          measureTextEm
        );
        const titlePx = toPx(titleFit.fontSize * PT_TO_MM);
        const specPx = toPx(specFit.fontSize * PT_TO_MM);
        const titleBlockH = titleFit.lines.length * titlePx * LINE_HEIGHT;
        const specBlockH = specFit.lines.length * specPx * LINE_HEIGHT;
        const gapPx = toPx(1.5);
        const startY = trimY + (trimPxH - (titleBlockH + gapPx + specBlockH)) / 2;

        return [
          ...titleFit.lines.map((line, i) =>
            renderTextPath({
              text: line,
              x: trimX + trimPxW / 2,
              y: startY + titlePx * 0.88 + i * titlePx * LINE_HEIGHT,
              fontSize: titlePx,
              fill: "#111111",
              anchor: "middle",
            })
          ),
          ...specFit.lines.map((line, i) =>
            renderTextPath({
              text: line,
              x: trimX + trimPxW / 2,
              y: startY + titleBlockH + gapPx + specPx * 0.88 + i * specPx * LINE_HEIGHT,
              fontSize: specPx,
              fill: "#57534e",
              anchor: "middle",
            })
          ),
        ].join("\n  ");
      })();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">
  <rect width="${widthPx}" height="${heightPx}" fill="#ffffff" />
  ${artworkSvg}
</svg>`;

  return { svg, totalWidthMm, totalHeightMm, dpi, widthPx, heightPx };
}

export async function renderArtworkPng(
  input: ArtworkRenderInput,
  opts?: { fast?: boolean }
): Promise<{ png: Buffer; totalWidthMm: number; totalHeightMm: number; dpi: number }> {
  const { svg, totalWidthMm, totalHeightMm, dpi } = buildArtworkSvg(input);
  const png = await sharp(Buffer.from(svg))
    .png({ compressionLevel: opts?.fast ? 1 : 6 })
    .withMetadata({ density: dpi })
    .toBuffer();
  return { png, totalWidthMm, totalHeightMm, dpi };
}

export async function renderArtworkPdf(
  input: ArtworkRenderInput,
  opts?: { fast?: boolean }
): Promise<{ pdf: Buffer; png: Buffer; totalWidthMm: number; totalHeightMm: number; dpi: number }> {
  const { png, totalWidthMm, totalHeightMm, dpi } = await renderArtworkPng(input, opts);
  const pdfDoc = await PDFDocument.create();
  const pageWidthPt = totalWidthMm * MM_TO_PT;
  const pageHeightPt = totalHeightMm * MM_TO_PT;
  const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);
  const embedded = await pdfDoc.embedPng(png);
  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: pageWidthPt,
    height: pageHeightPt,
  });
  const pdf = Buffer.from(await pdfDoc.save());
  return { pdf, png, totalWidthMm, totalHeightMm, dpi };
}

async function loadOrderArtworkContext(
  admin: SupabaseClient,
  orderId: string,
  orderItemId?: string
) {
  const gate = await getOrderApprovalGate(admin, orderId);
  if (!gate.unlocked) {
    throw new Error("Print files are locked until a proof is approved and the order is in production");
  }

  const { data: order } = await admin
    .from("orders")
    .select("id, order_number, status, order_items(id, product_id, design_id, quantity, config)")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) throw new Error("Order not found");

  const items = (order.order_items ?? []) as OrderItemJoin[];
  const item = orderItemId ? items.find((i) => i.id === orderItemId) : items[0];
  if (!item) throw new Error("Order item not found");

  const { data: product } = await admin
    .from("products")
    .select("id, slug, name")
    .eq("id", item.product_id)
    .maybeSingle();

  let canvas: CanvasDoc | null = null;
  let templateId: string | null = null;
  if (item.design_id) {
    const { data: design } = await admin
      .from("designs")
      .select("canvas, template_id")
      .eq("id", item.design_id)
      .maybeSingle();
    canvas = (design?.canvas as CanvasDoc | null) ?? null;
    templateId = design?.template_id ?? canvas?.templateId ?? null;
  }

  const templateQuery = templateId
    ? admin
        .from("templates")
        .select("id, name, width_mm, height_mm, bleed_mm, dpi, placeholders")
        .eq("id", templateId)
        .maybeSingle()
    : admin
        .from("templates")
        .select("id, name, width_mm, height_mm, bleed_mm, dpi, placeholders")
        .eq("product_id", item.product_id)
        .eq("active", true)
        .order("name")
        .limit(1)
        .maybeSingle();

  const { data: tplRow } = await templateQuery;
  const template: ArtworkTemplate | null = tplRow
    ? {
        id: tplRow.id,
        name: tplRow.name,
        widthMm: Number(tplRow.width_mm),
        heightMm: Number(tplRow.height_mm),
        bleedMm: Number(tplRow.bleed_mm),
        dpi: Number(tplRow.dpi) || PRINT_DPI,
        placeholders: (tplRow.placeholders ?? []) as Placeholder[],
      }
    : null;

  return {
    orderNumber: order.order_number as string,
    item,
    productSlug: product?.slug ?? "print",
    productName: item.config?.name ?? product?.name ?? "Custom print",
    widthMm: Number(item.config?.w ?? canvas?.widthMm ?? template?.widthMm ?? 100),
    heightMm: Number(item.config?.h ?? canvas?.heightMm ?? template?.heightMm ?? 100),
    bleedMm: canvas?.bleedMm ?? template?.bleedMm ?? 3,
    dpi: template?.dpi ?? PRINT_DPI,
    material: item.config?.material ?? "standard",
    quantity: Number(item.quantity ?? 1),
    canvas,
    template,
  };
}

async function storeAndRecordPrintFile(params: {
  admin: SupabaseClient;
  orderId: string;
  orderItemId: string;
  orderNumber: string;
  fileName: string;
  kind: PrintFileKind;
  contentType: string;
  buffer: Buffer;
}): Promise<PrintFileRow> {
  const { admin, orderId, orderItemId, orderNumber, fileName, kind, contentType, buffer } = params;
  const storagePath = `${safeToken(orderNumber, "ORDER")}/${fileName}`;

  const { error: uploadErr } = await admin.storage
    .from("print-files")
    .upload(storagePath, buffer, { contentType, upsert: true });

  if (uploadErr) {
    throw new Error(`Could not upload print file ${fileName}: ${uploadErr.message}`);
  }

  const { data: row, error: insertErr } = await admin
    .from("print_files")
    .insert({
      order_id: orderId,
      order_item_id: orderItemId,
      kind,
      file_name: fileName,
      storage_path: storagePath,
    })
    .select("*")
    .single();

  if (insertErr || !row) {
    await admin.storage.from("print-files").remove([storagePath]);
    throw new Error(insertErr?.message ?? "Database gate blocked print_files insert");
  }

  return row as PrintFileRow;
}

export async function generateSingleOrderPrintFiles(params: {
  admin: SupabaseClient;
  orderId: string;
  orderItemId?: string;
}): Promise<PrintFileRow[]> {
  const ctx = await loadOrderArtworkContext(params.admin, params.orderId, params.orderItemId);
  const { pdf, png } = await renderArtworkPdf({
    productName: ctx.productName,
    widthMm: ctx.widthMm,
    heightMm: ctx.heightMm,
    bleedMm: ctx.bleedMm,
    dpi: ctx.dpi,
    material: ctx.material,
    quantity: ctx.quantity,
    canvas: ctx.canvas,
    placeholders: ctx.template?.placeholders,
  });

  const date = new Date().toISOString().slice(0, 10);
  const pdfName = formatPrintFileName({
    orderNumber: ctx.orderNumber,
    productSlug: ctx.productSlug,
    date,
    output: "0001",
    ext: "pdf",
  });
  const pngName = formatPrintFileName({
    orderNumber: ctx.orderNumber,
    productSlug: ctx.productSlug,
    date,
    output: "0001",
    ext: "png",
  });

  const pdfRow = await storeAndRecordPrintFile({
    admin: params.admin,
    orderId: params.orderId,
    orderItemId: ctx.item.id,
    orderNumber: ctx.orderNumber,
    fileName: pdfName,
    kind: "pdf",
    contentType: "application/pdf",
    buffer: pdf,
  });

  const pngRow = await storeAndRecordPrintFile({
    admin: params.admin,
    orderId: params.orderId,
    orderItemId: ctx.item.id,
    orderNumber: ctx.orderNumber,
    fileName: pngName,
    kind: "png",
    contentType: "image/png",
    buffer: png,
  });

  return [pdfRow, pngRow];
}

export async function generateCsvBatchPrintFiles(params: {
  admin: SupabaseClient;
  orderId: string;
  csvText: string;
  orderItemId?: string;
}): Promise<{ file: PrintFileRow; rowCount: number }> {
  const ctx = await loadOrderArtworkContext(params.admin, params.orderId, params.orderItemId);
  if (!ctx.template) {
    throw new Error("No active template found for this product to run CSV merge");
  }

  const { rows } = parseAndValidateCsv(params.csvText, ctx.template.placeholders);
  const date = new Date().toISOString().slice(0, 10);
  const orderFolder = safeToken(ctx.orderNumber, "ORDER");
  const zip = new JSZip();
  const folder = zip.folder(orderFolder) ?? zip;

  const BATCH_SIZE = 8;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const slice = rows.slice(start, start + BATCH_SIZE);
    const rendered = await Promise.all(
      slice.map(async (row, offset) => {
        const index = start + offset + 1;
        const mergedCanvas = applyRowToCanvas({
          canvas: ctx.canvas,
          template: ctx.template!,
          row,
        });
        const { pdf } = await renderArtworkPdf(
          {
            productName: ctx.productName,
            widthMm: ctx.widthMm,
            heightMm: ctx.heightMm,
            bleedMm: ctx.bleedMm,
            dpi: ctx.dpi,
            material: ctx.material,
            quantity: 1,
            canvas: mergedCanvas,
            placeholders: ctx.template!.placeholders,
          },
          { fast: true }
        );
        const fileName = formatPrintFileName({
          orderNumber: ctx.orderNumber,
          productSlug: ctx.productSlug,
          date,
          output: String(index).padStart(4, "0"),
          ext: "pdf",
        });
        return { fileName, pdf };
      })
    );

    for (const item of rendered) {
      folder.file(item.fileName, item.pdf);
    }
  }

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const zipName = formatPrintFileName({
    orderNumber: ctx.orderNumber,
    productSlug: ctx.productSlug,
    date,
    output: "batch",
    ext: "zip",
  });

  const file = await storeAndRecordPrintFile({
    admin: params.admin,
    orderId: params.orderId,
    orderItemId: ctx.item.id,
    orderNumber: ctx.orderNumber,
    fileName: zipName,
    kind: "csv_zip",
    contentType: "application/zip",
    buffer: zipBuffer,
  });

  return { file, rowCount: rows.length };
}

export async function getOrderPrintFilesWithUrls(
  admin: SupabaseClient,
  orderId: string
): Promise<PrintFileRow[]> {
  const { data: rows } = await admin
    .from("print_files")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });

  const files = (rows ?? []) as PrintFileRow[];
  if (files.length === 0) return [];

  return Promise.all(
    files.map(async (f) => {
      const { data: signed } = await admin.storage
        .from("print-files")
        .createSignedUrl(f.storage_path, 3600, { download: f.file_name });
      return {
        ...f,
        signedUrl: signed?.signedUrl ?? null,
      };
    })
  );
}
