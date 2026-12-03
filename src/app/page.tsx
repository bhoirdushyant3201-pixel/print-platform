import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";

async function Divisions() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("divisions")
    .select("name")
    .order("sort_order");

  return (
    <>
      {error && <p className="text-red-600">{error.message}</p>}
      <ul className="mt-4 list-disc pl-6">
        {data?.map((d) => (
          <li key={d.name}>{d.name}</li>
        ))}
      </ul>
    </>
  );
}

export default function Home() {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">Connection test</h1>
      <Suspense fallback={<p className="mt-4">Loading...</p>}>
        <Divisions />
      </Suspense>
    </main>
  );
}