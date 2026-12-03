"use client";

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="rounded border border-neutral-400 px-4 py-2"
    >
      Print / save as PDF
    </button>
  );
}