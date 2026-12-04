import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_CSV_ROWS,
  MM_TO_PT,
  applyRowToCanvas,
  buildArtworkSvg,
  formatPrintFileName,
  generateCsvBatchPrintFiles,
  generateSingleOrderPrintFiles,
  parseAndValidateCsv,
  renderArtworkPdf,
  type ArtworkTemplate,
} from "./printFiles";

const raceTemplate: ArtworkTemplate = {
  id: "tpl-race",
  name: "Standard race number",
  widthMm: 150,
  heightMm: 200,
  bleedMm: 3,
  dpi: 300,
  placeholders: [
    {
      key: "number",
      x: 10,
      y: 40,
      w: 130,
      h: 90,
      minFont: 48,
      maxFont: 120,
      tracking: 0,
      shrinkToFit: true,
    },
    {
      key: "name",
      x: 10,
      y: 140,
      w: 130,
      h: 25,
      minFont: 10,
      maxFont: 28,
      tracking: 0,
      shrinkToFit: true,
    },
  ],
};

function lockedAdminMock(): SupabaseClient {
  return {
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === "orders") {
            return { maybeSingle: async () => ({ data: { status: "proof" } }) };
          }
          return {
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: null }),
                }),
              }),
            }),
          };
        },
      }),
    }),
  } as unknown as SupabaseClient;
}

describe("printFiles", () => {
  it("formats print filenames as OrderID_ProductType_Date_Output", () => {
    expect(
      formatPrintFileName({
        orderNumber: "ORD-1001",
        productSlug: "race-number",
        date: "2026-12-04",
        output: "0001",
        ext: "pdf",
      })
    ).toBe("ORD-1001_race-number_2026-12-04_0001.pdf");
  });

  it("validates CSV headers against template placeholders and enforces row cap", () => {
    const ok = parseAndValidateCsv(
      "number, name\n101, Alice Runner\n102, Bob Sprinter\n",
      raceTemplate.placeholders
    );
    expect(ok.rows).toHaveLength(2);
    expect(ok.rows[0].name).toBe("Alice Runner");

    expect(() =>
      parseAndValidateCsv("number,team\n101,Red", raceTemplate.placeholders)
    ).toThrow(/Missing CSV header\(s\): name/);

    const tooMany = ["number,name", ...Array.from({ length: MAX_CSV_ROWS + 1 }, (_, i) => `${i + 1},Runner ${i + 1}`)].join("\n");
    expect(() => parseAndValidateCsv(tooMany, raceTemplate.placeholders)).toThrow(
      new RegExp(`${MAX_CSV_ROWS}-row`)
    );
  });

  it("applies CSV row values using shared fitText and server TTF metrics", () => {
    const shortMerged = applyRowToCanvas({
      canvas: null,
      template: raceTemplate,
      row: { number: "42", name: "Ada" },
    });
    const longMerged = applyRowToCanvas({
      canvas: null,
      template: raceTemplate,
      row: { number: "42", name: "Alexandrina Bartholomew-Wellington The Third" },
    });

    const shortNameObj = shortMerged.objects.find((o) => o.type === "text" && o.placeholderKey === "name");
    const longNameObj = longMerged.objects.find((o) => o.type === "text" && o.placeholderKey === "name");

    expect(shortNameObj?.type).toBe("text");
    expect(longNameObj?.type).toBe("text");
    if (shortNameObj?.type === "text" && longNameObj?.type === "text") {
      expect(longNameObj.fontSize).toBeLessThan(shortNameObj.fontSize);
      expect(longNameObj.fontSize).toBeGreaterThanOrEqual(10);
    }
  });

  it("renders 300 DPI PNG and full-bleed PDF with embedded glyph paths", async () => {
    const built = buildArtworkSvg({
      productName: "Custom label",
      widthMm: 80,
      heightMm: 50,
      bleedMm: 3,
      dpi: 300,
      material: "clear",
      quantity: 100,
    });
    expect(built.totalWidthMm).toBe(86);
    expect(built.totalHeightMm).toBe(56);
    expect(built.widthPx).toBe(Math.round((86 * 300) / 25.4));
    expect(built.svg).toContain("<path ");
    expect(built.svg).not.toContain("<text");

    const { pdf, png } = await renderArtworkPdf({
      productName: "Custom label",
      widthMm: 80,
      heightMm: 50,
      bleedMm: 3,
      dpi: 300,
      material: "clear",
      quantity: 100,
    });
    expect(png.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const loaded = await PDFDocument.load(pdf);
    const page = loaded.getPage(0);
    expect(page.getWidth()).toBeCloseTo(86 * MM_TO_PT, 1);
    expect(page.getHeight()).toBeCloseTo(56 * MM_TO_PT, 1);
  });

  it("blocks print-file generation when no proof is approved", async () => {
    const admin = lockedAdminMock();
    await expect(
      generateSingleOrderPrintFiles({ admin, orderId: "ord-1" })
    ).rejects.toThrow(/locked/i);

    await expect(
      generateCsvBatchPrintFiles({ admin, orderId: "ord-1", csvText: "text\nHello" })
    ).rejects.toThrow(/locked/i);
  });

  it("zips merged CSV PDFs into an order folder and records print_files", async () => {
    let uploadedPath = "";
    let uploadedBuf: Buffer | null = null;
    let insertedRow: Record<string, unknown> | null = null;

    const unlockedAdmin = {
      from: (table: string) => {
        if (table === "orders") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "ord-1",
                    order_number: "ORD-1001",
                    status: "production",
                    order_items: [
                      {
                        id: "item-1",
                        product_id: "prod-race",
                        design_id: null,
                        quantity: 2,
                        config: { name: "Race number", w: 150, h: 200, material: "tyvek" },
                      },
                    ],
                  },
                }),
              }),
            }),
          };
        }
        if (table === "proofs") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({ data: { id: "proof-1", version: 1 } }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "products") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "prod-race", slug: "race-number", name: "Race number" },
                }),
              }),
            }),
          };
        }
        if (table === "templates") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: {
                          id: raceTemplate.id,
                          name: raceTemplate.name,
                          width_mm: raceTemplate.widthMm,
                          height_mm: raceTemplate.heightMm,
                          bleed_mm: raceTemplate.bleedMm,
                          dpi: raceTemplate.dpi,
                          placeholders: raceTemplate.placeholders,
                        },
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "print_files") {
          return {
            insert: (row: Record<string, unknown>) => {
              insertedRow = row;
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: "pf-1", created_at: "2026-12-04T00:00:00Z", ...row },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
      storage: {
        from: () => ({
          upload: async (path: string, buf: Buffer) => {
            uploadedPath = path;
            uploadedBuf = buf;
            return { error: null };
          },
        }),
      },
    } as unknown as SupabaseClient;

    const res = await generateCsvBatchPrintFiles({
      admin: unlockedAdmin,
      orderId: "ord-1",
      csvText: "number,name\n101,Alice Runner\n102,Bob Sprinter",
    });

    expect(res.rowCount).toBe(2);
    expect(uploadedPath).toMatch(/^ORD-1001\/ORD-1001_race-number_\d{4}-\d{2}-\d{2}_batch\.zip$/);
    expect(insertedRow).toMatchObject({ order_id: "ord-1", kind: "csv_zip" });
    expect(uploadedBuf).not.toBeNull();

    const zip = await JSZip.loadAsync(uploadedBuf!);
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/^ORD-1001\/ORD-1001_race-number_\d{4}-\d{2}-\d{2}_0001\.pdf$/);
    expect(names[1]).toMatch(/^ORD-1001\/ORD-1001_race-number_\d{4}-\d{2}-\d{2}_0002\.pdf$/);

    const firstPdf = await zip.files[names[0]].async("nodebuffer");
    expect(firstPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
