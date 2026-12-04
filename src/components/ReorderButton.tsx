"use client";

import { useState } from "react";

export default function ReorderButton({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.url) {
      window.location.href = data.url;
    } else {
      setErr(data.error ?? "Could not reorder");
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium transition hover:border-accent disabled:opacity-50"
      >
        {busy ? "Starting…" : "Reorder"}
      </button>
      {err && <span className="mt-1 text-xs text-red-600">{err}</span>}
    </span>
  );
}
