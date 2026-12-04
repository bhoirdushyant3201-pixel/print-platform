"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PrintFileRow } from "@/lib/printFiles";

const KIND_LABEL: Record<string, string> = {
  pdf: "PDF",
  png: "PNG 300 DPI",
  csv_zip: "CSV ZIP",
};

export default function PrintFilesAction({
  orderId,
  files,
  placeholderKeys,
}: {
  orderId: string;
  files: PrintFileRow[];
  placeholderKeys: string[];
}) {
  const router = useRouter();
  const csvRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"single" | "csv" | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  async function generateSingle() {
    setErr("");
    setNote("");
    setBusy("single");
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/print-files`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "Failed to generate print files");
        setBusy(null);
        return;
      }
      setNote("Generated 300 DPI PNG and full-bleed PDF.");
      setBusy(null);
      router.refresh();
    } catch {
      setErr("Network error while generating print files");
      setBusy(null);
    }
  }

  async function uploadCsv(file: File) {
    setErr("");
    setNote("");
    setBusy("csv");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/admin/orders/${orderId}/print-files`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "CSV merge failed");
        setBusy(null);
        return;
      }
      setNote(`Merged ${data.rowCount ?? 0} CSV row(s) into ZIP.`);
      setBusy(null);
      router.refresh();
    } catch {
      setErr("Network error during CSV merge");
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={generateSingle}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "single" ? "Rendering..." : "Generate Print PDF + PNG"}
        </button>

        {placeholderKeys.length > 0 && (
          <>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => csvRef.current?.click()}
              title={`Required CSV columns: ${placeholderKeys.join(", ")}`}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === "csv" ? "Merging CSV..." : "CSV Merge (.zip)"}
            </button>
            <input
              ref={csvRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadCsv(f);
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>

      {placeholderKeys.length > 0 && (
        <p className="text-[11px] text-muted">
          CSV headers: <span className="font-mono">{placeholderKeys.join(", ")}</span> (max 300 rows/run)
        </p>
      )}

      {note && <p className="text-xs text-green-700">{note}</p>}
      {err && <p className="text-xs text-red-600">{err}</p>}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {files.map((f) => (
            <a
              key={f.id}
              href={f.signedUrl ?? "#"}
              download={f.file_name}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-background px-2 py-1 text-[11px] font-medium hover:border-accent hover:text-accent"
            >
              <span className="rounded bg-neutral-200 px-1 py-0.5 font-mono text-[10px] text-neutral-800">
                {KIND_LABEL[f.kind] ?? f.kind}
              </span>
              <span className="max-w-[220px] truncate font-mono">{f.file_name}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
