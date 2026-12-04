import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  generateCsvBatchPrintFiles,
  generateSingleOrderPrintFiles,
  getOrderPrintFilesWithUrls,
} from "@/lib/printFiles";

export const runtime = "nodejs";
export const maxDuration = 60;

const SingleBody = z
  .object({
    orderItemId: z.string().uuid().optional(),
  })
  .optional();

const MAX_CSV_BYTES = 2 * 1024 * 1024;

async function requireAdminApi() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Please log in" }, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.role !== "admin") {
    return { error: NextResponse.json({ error: "Admin access required" }, { status: 403 }) };
  }

  return { user };
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id: orderId } = await context.params;
  const admin = createAdminClient();
  const files = await getOrderPrintFilesWithUrls(admin, orderId);
  return NextResponse.json({ files });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id: orderId } = await context.params;
  const admin = createAdminClient();
  const ct = req.headers.get("content-type") ?? "";

  try {
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      const rawItemId = form?.get("orderItemId");
      const orderItemId =
        typeof rawItemId === "string" && z.string().uuid().safeParse(rawItemId).success
          ? rawItemId
          : undefined;

      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Please upload a non-empty CSV file" }, { status: 400 });
      }
      if (file.size > MAX_CSV_BYTES) {
        return NextResponse.json({ error: "CSV file exceeds 2 MB limit" }, { status: 400 });
      }

      const csvText = await file.text();
      const result = await generateCsvBatchPrintFiles({
        admin,
        orderId,
        csvText,
        orderItemId,
      });
      return NextResponse.json(
        { files: [result.file], rowCount: result.rowCount },
        { status: 201 }
      );
    }

    const json = await req.json().catch(() => undefined);
    const parsed = SingleBody.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const files = await generateSingleOrderPrintFiles({
      admin,
      orderId,
      orderItemId: parsed.data?.orderItemId,
    });
    return NextResponse.json({ files }, { status: 201 });
  } catch (e) {
    const msg = (e as Error).message || "Could not generate print files";
    const status = msg.includes("locked")
      ? 409
      : msg.includes("not found")
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
