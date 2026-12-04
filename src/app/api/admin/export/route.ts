import { NextResponse } from "next/server";
import Papa from "papaparse";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type Item = {
  quantity: number;
  line_total: number | string;
  config: { name?: string; w?: number; h?: number; material?: string } | null;
  discount_pct: number | string | null;
};

type Row = {
  order_number: string;
  invoice_number: string;
  created_at: string;
  paid_at: string | null;
  total: number | string;
  vat_total: number | string;
  customer_email: string | null;
  shipping_address: { name?: string } | null;
  order_items: Item[] | null;
};

const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

// Xero accepts DD/MM/YYYY.
function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

// Stop spreadsheet formula injection from names typed by customers.
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const admin = createAdminClient();
  const { data } = await admin
    .from("orders")
    .select(
      "order_number, invoice_number, created_at, paid_at, total, vat_total, customer_email, shipping_address, order_items(quantity, line_total, discount_pct, config)"
    )
    .not("paid_at", "is", null)
    .order("created_at", { ascending: true });

  const rows: Record<string, string | number>[] = [];
  for (const o of (data ?? []) as Row[]) {
    const total = Number(o.total);
    const net = total - Number(o.vat_total);
    // Prices are VAT-inclusive, so each line is scaled to its net share of the order.
    const netRatio = total > 0 ? net / total : 1;
    for (const it of o.order_items ?? []) {
      const qty = Math.max(1, Number(it.quantity));
      const lineNet = Number(it.line_total) * netRatio;
      const c = it.config;
      const discount = Number(it.discount_pct ?? 0) > 0 ? `, ${it.discount_pct}% volume discount` : "";
      rows.push({
        ContactName: safe(o.shipping_address?.name ?? o.customer_email ?? "Customer"),
        InvoiceNumber: o.invoice_number,
        InvoiceDate: fmtDate(o.paid_at ?? o.created_at),
        Description: safe(`${c?.name ?? "Print item"} ${c?.w ?? ""}x${c?.h ?? ""} mm, ${c?.material ?? ""}${discount}`),
        Quantity: qty,
        UnitAmount: round4(lineNet / qty),
        TaxType: "20% (VAT on Income)",
        Reference: o.order_number,
        Currency: "GBP",
      });
    }
  }

  const csv = Papa.unparse(rows, {
    columns: [
      "ContactName",
      "InvoiceNumber",
      "InvoiceDate",
      "Description",
      "Quantity",
      "UnitAmount",
      "TaxType",
      "Reference",
      "Currency",
    ],
  });

  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-xero-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
