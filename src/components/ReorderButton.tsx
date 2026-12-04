// Save as: src/components/ReorderButton.tsx
"use client";

import { useState } from "react";

export default function ReorderButton({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function reorder() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setErr(data.error ?? "Reorder failed");
    } catch {
      setErr("Reorder failed. Please try again.");
    }
    setBusy(false);
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={reorder}
        disabled={busy}
        className="rounded border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
      >
        {busy ? "Redirecting..." : "Reorder"}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
