import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { geometryIssues, type Placeholder, type PrintArea } from "@/lib/designer";

const fail = (error: string, status: number, issues?: string[]) =>
  NextResponse.json({ error, issues }, { status });

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Sign in to save your design.", 401);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid request.", 400);
  }

  const templateId = typeof body.templateId === "string" ? body.templateId : "";
  const canvas = body.canvas as { version?: number; objects?: unknown[] } | undefined;
  if (!templateId || !canvas || canvas.version !== 1 || !Array.isArray(canvas.objects)) {
    return fail("Invalid design.", 400);
  }
  if (canvas.objects.length > 50) return fail("A design can have at most 50 objects.", 422);
  if (JSON.stringify(canvas).length > 3_500_000) {
    return fail("This design is too large. Use smaller images.", 413);
  }

  // Template geometry comes from the database, never from the client.
  const { data: template } = await supabase
    .from("templates")
    .select("id, width_mm, height_mm, bleed_mm, print_area, placeholders")
    .eq("id", templateId)
    .eq("active", true)
    .maybeSingle();
  if (!template) return fail("Template not found.", 404);

  const issues = geometryIssues(
    canvas.objects,
    template.print_area as PrintArea,
    template.placeholders as Placeholder[],
  );
  if (issues.length > 0) return fail(issues[0], 422, issues);

  const name = (
    typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Untitled design"
  ).slice(0, 80);

  const stored = {
    version: 1,
    templateId,
    widthMm: Number(template.width_mm),
    heightMm: Number(template.height_mm),
    bleedMm: Number(template.bleed_mm),
    objects: canvas.objects,
  };

  const id = typeof body.id === "string" ? body.id : null;
  if (id) {
    const { data, error } = await supabase
      .from("designs")
      .update({ name, template_id: templateId, canvas: stored })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    if (error || !data) return fail("Could not update that design.", 400);
    return NextResponse.json({ id: data.id });
  }

  const { data, error } = await supabase
    .from("designs")
    .insert({ user_id: user.id, template_id: templateId, name, canvas: stored })
    .select("id")
    .single();
  if (error) return fail(error.message, 400);
  return NextResponse.json({ id: data.id });
}
