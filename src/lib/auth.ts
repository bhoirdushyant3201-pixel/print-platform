// Server-side auth helpers. Every protected page calls one of these, so access
// is enforced on the server even if the proxy is bypassed.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export function safeNext(next?: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export async function requireUser(next: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, role")
    .eq("id", user.id)
    .maybeSingle();

  return { supabase, user, profile };
}

export async function requireAdmin() {
  const ctx = await requireUser("/admin");
  if (ctx.profile?.role !== "admin") redirect("/dashboard");
  return ctx;
}
