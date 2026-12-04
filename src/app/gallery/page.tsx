import { createClient } from "@/lib/supabase/server";
import FadeIn from "@/components/FadeIn";
import GalleryArt from "@/components/GalleryArt";

export const metadata = { title: "Gallery · Print Platform" };

type Division = { id: string; name: string; sort_order: number };
type Item = { id: string; division_id: string; title: string; image_url: string; sort_order: number };

export default async function GalleryPage() {
  const supabase = await createClient();
  const [{ data: divs }, { data: rows }] = await Promise.all([
    supabase.from("divisions").select("id, name, sort_order").eq("active", true).order("sort_order"),
    supabase
      .from("gallery_items")
      .select("id, division_id, title, image_url, sort_order")
      .eq("active", true)
      .order("sort_order"),
  ]);

  const divisions = (divs ?? []) as Division[];
  const items = (rows ?? []) as Item[];
  const groups = divisions
    .map((d) => ({ d, items: items.filter((i) => i.division_id === d.id) }))
    .filter((g) => g.items.length > 0);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <FadeIn>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Gallery</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Work by product family</h1>
        <p className="mt-2 max-w-xl text-muted">A look at what each division produces.</p>
      </FadeIn>

      {groups.length === 0 ? (
        <p className="mt-10 text-muted">No gallery items yet.</p>
      ) : (
        <>
          <nav className="mt-6 flex flex-wrap gap-2">
            {groups.map(({ d }) => (
              <a
                key={d.id}
                href={`#div-${d.id}`}
                className="rounded-full border border-border bg-surface px-3 py-1 text-sm transition hover:border-accent"
              >
                {d.name}
              </a>
            ))}
          </nav>

          {groups.map(({ d, items: list }, gi) => (
            <section key={d.id} id={`div-${d.id}`} className="mt-12 scroll-mt-20">
              <h2 className="font-display text-xl font-semibold">{d.name}</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((it, i) => (
                  <FadeIn key={it.id} delay={0.05 * (gi + i)}>
                    <figure className="overflow-hidden rounded-lg border border-border bg-surface">
                      {it.image_url.startsWith("art:") ? (
                        <GalleryArt spec={it.image_url} className="aspect-[4/3] w-full" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={it.image_url} alt={it.title} className="aspect-[4/3] w-full object-cover" />
                      )}
                      <figcaption className="px-4 py-3 text-sm font-medium">{it.title}</figcaption>
                    </figure>
                  </FadeIn>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
