"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function ProofAction({
  orderId,
  nextVersion,
  disabled,
}: {
  orderId: string;
  nextVersion: number;
  disabled?: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function issueProof(file?: File) {
    setErr("");
    setBusy(true);
    try {
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        res = await fetch(`/api/admin/orders/${orderId}/proofs`, {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch(`/api/admin/orders/${orderId}/proofs`, {
          method: "POST",
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "Failed to issue proof");
        setBusy(false);
        return;
      }
      setBusy(false);
      router.refresh();
    } catch {
      setErr("Network error while issuing proof");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => issueProof()}
        className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Issuing..." : `Generate Proof v${nextVersion}`}
      </button>
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => fileRef.current?.click()}
        className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
      >
        Upload file
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void issueProof(f);
          e.target.value = "";
        }}
      />
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}
