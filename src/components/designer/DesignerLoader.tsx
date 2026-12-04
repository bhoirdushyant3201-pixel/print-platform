"use client";

import dynamic from "next/dynamic";
import type { TemplateData } from "@/lib/designer";

// Konva needs a browser canvas, so the editor is never rendered on the server.
const DesignerCanvas = dynamic(() => import("./DesignerCanvas"), {
  ssr: false,
  loading: () => <p className="text-sm text-neutral-500">Loading designer…</p>,
});

export default function DesignerLoader(props: {
  productName: string;
  productSlug: string;
  defaultMaterial: string;
  template: TemplateData;
}) {
  return <DesignerCanvas {...props} />;
}
