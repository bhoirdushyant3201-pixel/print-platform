import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import NavLinks from "@/components/NavLinks";

export default async function Header() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role: string | null = null;
  if (user) {
    const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    role = data?.role ?? null;
  }

  return (
    <header className="sticky top-0 z-20 border-b-4 border-accent bg-neutral-900 text-white shadow-md print:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
          <span className="inline-block h-4 w-4 bg-accent" aria-hidden />
          PRINT/PLATFORM
        </Link>
        <NavLinks signedIn={!!user} isAdmin={role === "admin"} />
      </div>
    </header>
  );
}
