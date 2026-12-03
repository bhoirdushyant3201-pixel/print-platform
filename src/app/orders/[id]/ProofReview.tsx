"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ApprovalGateState, ProofRow, ProofStatus } from "@/lib/proofs";

const STATUS_BADGE: Record<ProofStatus, { label: string; cls: string }> = {
  pending: { label: "Pending your review", cls: "bg-amber-100 text-amber-900 border-amber-300" },
  approved: { label: "Approved", cls: "bg-green-100 text-green-900 border-green-300" },
  changes_requested: { label: "Changes requested", cls: "bg-red-100 text-red-900 border-red-300" },
  superseded: { label: "Superseded", cls: "bg-neutral-100 text-neutral-600 border-neutral-300" },
};

export default function ProofReview({
  orderId,
  proofs,
  gate,
  canRespond,
}: {
  orderId: string;
  proofs: ProofRow[];
  gate: ApprovalGateState;
  canRespond: boolean;
}) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  async function submitAction(proofId: string, action: "approved" | "changes_requested") {
    setErr("");
    if (action === "changes_requested" && !comment.trim()) {
      setErr("Please describe what changes are needed before requesting a revision.");
      return;
    }
    setBusy(action);
    try {
      const res = await fetch(`/api/orders/${orderId}/proofs/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proofId, action, comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "Could not submit your response");
        setBusy(null);
        return;
      }
      setComment("");
      setBusy(null);
      router.refresh();
    } catch {
      setErr("Network error while submitting proof response");
      setBusy(null);
    }
  }

  return (
    <section className="mt-8 border-t border-neutral-200 pt-6 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Proofs &amp; Approval Gate</h2>
          <p className="text-sm opacity-70">
            Every revision is versioned. Print-ready production files unlock only after you approve a proof.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            gate.unlocked
              ? "border-green-300 bg-green-100 text-green-900"
              : "border-neutral-300 bg-neutral-100 text-neutral-700"
          }`}
        >
          {gate.unlocked
            ? `Print files unlocked (v${gate.approvedVersion} approved)`
            : "Print files locked · awaiting proof approval"}
        </span>
      </div>

      {proofs.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-neutral-300 p-5 text-sm opacity-75">
          No proof has been issued yet. Once our studio generates Proof v1, it will appear here for your approval.
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {proofs.map((proof) => {
            const badge = STATUS_BADGE[proof.status];
            const isPdf = proof.preview_path.toLowerCase().endsWith(".pdf");
            const isPending = proof.status === "pending";

            return (
              <div
                key={proof.id}
                className={`rounded-lg border p-4 ${
                  isPending ? "border-orange-400 bg-orange-50/40" : "border-neutral-200 bg-white"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold">v{proof.version}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <span className="text-xs opacity-60">
                    Issued {new Date(proof.created_at).toLocaleString("en-GB")}
                  </span>
                </div>

                {proof.signedUrl && (
                  <div className="mt-3 overflow-hidden rounded border border-neutral-200 bg-neutral-50">
                    {isPdf ? (
                      <div className="p-4 text-sm">
                        <a
                          href={proof.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-orange-600 underline"
                        >
                          Open Proof v{proof.version} PDF ↗
                        </a>
                      </div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={proof.signedUrl}
                        alt={`Proof v${proof.version}`}
                        className="max-h-[460px] w-full object-contain"
                      />
                    )}
                  </div>
                )}

                {proof.approvals && proof.approvals.length > 0 && (
                  <ul className="mt-3 space-y-1.5 border-t border-neutral-200 pt-3 text-xs">
                    {proof.approvals.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2">
                        <span>
                          <strong className="uppercase">{a.action.replace("_", " ")}</strong>
                          {a.comment ? ` — "${a.comment}"` : ""}
                        </span>
                        <span className="opacity-60">
                          {new Date(a.created_at).toLocaleString("en-GB")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {isPending && canRespond && (
                  <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4">
                    <textarea
                      rows={2}
                      maxLength={1000}
                      placeholder="Optional approval note, or describe the changes you need..."
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm"
                    />
                    {err && <p className="text-sm text-red-600">{err}</p>}
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => submitAction(proof.id, "approved")}
                        className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                      >
                        {busy === "approved" ? "Approving..." : `Approve Proof v${proof.version}`}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => submitAction(proof.id, "changes_requested")}
                        className="rounded-md border border-neutral-400 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50"
                      >
                        {busy === "changes_requested" ? "Sending..." : "Request changes"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
