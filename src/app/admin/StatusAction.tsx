"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Advances an order one pipeline step. The server decides whether it is allowed.
export default function StatusAction({
  orderId,
  to,
  label,
}: {
  orderId: string;
  to: string;
  label: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function advance() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not update the status");
      } else {
        router.refresh();
      }
    } catch {
      setError("Network error. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={advance}
        disabled={busy}
        className="rounded border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-surface disabled:opacity-50"
      >
        {busy ? "Updating…" : label}
      </button>
      {error && <span className="max-w-[16rem] text-right text-xs text-red-600">{error}</span>}
    </div>
  );
}
