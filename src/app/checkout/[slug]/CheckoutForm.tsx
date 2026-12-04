"use client";
import { useState } from "react";
import { useParams, useSearchParams } from "next/navigation";

export default function CheckoutForm() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug,
        w: sp.get("w"),
        h: sp.get("h"),
        material: sp.get("material"),
        qty: sp.get("qty"),
        designId: sp.get("design") || null,
        shipping: Object.fromEntries(f.entries()),
      }),
    });
    if (res.status === 401) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      return;
    }
    const data = await res.json();
    if (data.url) window.location.href = data.url;
    else {
      setErr(data.error ?? "Something went wrong");
      setBusy(false);
    }
  }

  const input = "w-full rounded border border-neutral-700 bg-transparent px-3 py-2";
  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3">
      <p className="text-sm opacity-70">
        {sp.get("w")}x{sp.get("h")} mm, {sp.get("material")}, qty {sp.get("qty")}
        {sp.get("design") ? " · Custom artwork attached" : ""}. The final price is confirmed on the server.
      </p>
      <input name="name" placeholder="Full name" required className={input} />
      <input name="line1" placeholder="Address" required className={input} />
      <input name="city" placeholder="City" required className={input} />
      <input name="postcode" placeholder="Postcode" required className={input} />
      <input name="country" placeholder="Country" defaultValue="United Kingdom" required className={input} />
      {err && <p className="text-red-500">{err}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-orange-600 px-4 py-3 font-medium text-white disabled:opacity-50">
        {busy ? "Redirecting..." : "Pay securely with Stripe"}
      </button>
    </form>
  );
}