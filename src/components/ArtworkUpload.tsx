"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const ALLOWED = ["pdf", "svg", "ai", "png"];
const MAX_MB = 20;

export default function ArtworkUpload({ slug }: { slug: string }) {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setMsg("");
    setErr("");
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED.includes(ext)) return setErr("Allowed types: PDF, SVG, AI, PNG.");
    if (file.size > MAX_MB * 1024 * 1024) return setErr(`File must be under ${MAX_MB} MB.`);

    setBusy(true);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    // Folder named after the user id, as the storage policy requires.
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${auth.user.id}/${Date.now()}_${safe}`;
    const { error: upErr } = await supabase.storage.from("artwork").upload(path, file);
    if (upErr) {
      setBusy(false);
      return setErr("Upload failed. Please try again.");
    }
    const res = await fetch("/api/artwork", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, path, name: file.name }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(data.error ?? "Could not save the artwork.");
    setMsg("Artwork uploaded and saved to your account (see Saved designs on your dashboard).");
    e.target.value = "";
  }

  return (
    <div className="mt-4 rounded-lg border border-neutral-300 p-4">
      <p className="font-medium">Or upload finished artwork</p>
      <p className="text-sm opacity-70">PDF, SVG, AI or PNG, up to {MAX_MB} MB.</p>
      <input
        type="file"
        accept=".pdf,.svg,.ai,.png"
        onChange={onChange}
        disabled={busy}
        className="mt-2 block w-full text-sm"
      />
      {busy && <p className="mt-2 text-sm">Uploading...</p>}
      {msg && <p className="mt-2 text-sm text-green-700">{msg}</p>}
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </div>
  );
}