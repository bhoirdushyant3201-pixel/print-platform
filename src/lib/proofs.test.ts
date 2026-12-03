import { describe, expect, it } from "vitest";
import { buildProofSvg, escapeXml, getOrderApprovalGate, renderProofPng } from "./proofs";
import type { SupabaseClient } from "@supabase/supabase-js";

function mockAdmin(orderStatus: string | null, approvedProof: { id: string; version: number } | null) {
  const chain = (table: string) => ({
    select: () => ({
      eq: () => {
        if (table === "orders") {
          return {
            maybeSingle: async () => ({ data: orderStatus ? { status: orderStatus } : null }),
          };
        }
        return {
          eq: () => ({
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: approvedProof }),
              }),
            }),
          }),
        };
      },
    }),
  });
  return { from: chain } as unknown as SupabaseClient;
}

describe("proofs", () => {
  it("escapes XML special characters safely", () => {
    expect(escapeXml(`A & B <tag> "quote" 'single'`)).toBe(
      "A &amp; B &lt;tag&gt; &quot;quote&quot; &apos;single&apos;"
    );
  });

  it("renders a valid PNG buffer for a proof with design objects", async () => {
    const svg = buildProofSvg({
      orderNumber: "ORD-1001",
      version: 2,
      productName: "Custom label",
      widthMm: 80,
      heightMm: 50,
      material: "clear",
      quantity: 100,
      canvas: {
        version: 1,
        templateId: "tpl-1",
        widthMm: 80,
        heightMm: 50,
        bleedMm: 3,
        objects: [
          {
            id: "t1",
            type: "text",
            text: "Hello & Co",
            x: 10,
            y: 12,
            w: 60,
            h: 20,
            rotation: 0,
            fontSize: 18,
            fontFamily: "Arial, Helvetica, sans-serif",
            fill: "#111111",
          },
        ],
      },
    });
    expect(svg).toContain("<path ");
    expect(svg).not.toContain("<text");

    const png = await renderProofPng({
      orderNumber: "ORD-1001",
      version: 1,
      productName: "Custom label",
      widthMm: 20,
      heightMm: 20,
      material: "clear",
      quantity: 1,
    });
    expect(png.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(png.length).toBeGreaterThan(2000);
  });

  it("enforces the approval gate strictly", async () => {
    const lockedNoProof = await getOrderApprovalGate(mockAdmin("proof", null), "ord-1");
    expect(lockedNoProof.unlocked).toBe(false);

    const lockedWrongStatus = await getOrderApprovalGate(
      mockAdmin("proof", { id: "p-1", version: 1 }),
      "ord-1"
    );
    expect(lockedWrongStatus.unlocked).toBe(false);

    const unlocked = await getOrderApprovalGate(
      mockAdmin("production", { id: "p-1", version: 2 }),
      "ord-1"
    );
    expect(unlocked.unlocked).toBe(true);
    expect(unlocked.approvedVersion).toBe(2);
  });
});
