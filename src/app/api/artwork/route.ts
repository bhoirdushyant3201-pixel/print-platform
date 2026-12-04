import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const Body = z.object({
  slug: z.string().min(1),
  path: z.string().min(3).max(300),
  name: z.string().min(1).max(200),
});

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { slug, path, name } = parsed.data;

  // The file must sit in this user's own folder and have an allowed type.
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (!path.startsWith(`${user.id}/`) || !["pdf", "svg", "ai", "png"].includes(ext))
    return NextResponse.json({ error: "Invalid file" }, { status: 400 });

  const { data: product } = await supabase
    .from("products")
    .select("id")
    .eq("slug", slug)
    .single();
  const { data: tpl } = product
    ? await supabase.from("templates").select("id").eq("product_id", product.id).limit(1).maybeSingle()
    : { data: null };

  // "own designs" row level security lets the customer insert only their own row.
  const { data: design, error } = await supabase
    .from("designs")
    .insert({
      user_id: user.id,
      template_id: tpl?.id ?? null,
      name: `Uploaded: ${name}`,
      config: { source: "upload", slug },
      upload_path: path,
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: "Could not save the artwork" }, { status: 500 });

  return NextResponse.json({ designId: design.id });
}