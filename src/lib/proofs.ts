import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { CanvasDoc, DesignObject } from "./designer";
import { PT_TO_MM } from "./fitText";
import { sendEmail } from "./email";
import { renderMultilineTextPaths, renderTextPath } from "./svgText";

export type ProofStatus = "pending" | "approved" | "changes_requested" | "superseded";
export type ApprovalAction = "approved" | "changes_requested";

export type ProofApprovalRow = {
  id: string;
  proof_id: string;
  user_id: string;
  action: ApprovalAction;
  comment: string | null;
  created_at: string;
};

export type ProofRow = {
  id: string;
  order_id: string;
  version: number;
  preview_path: string;
  status: ProofStatus;
  created_by: string | null;
  created_at: string;
  signedUrl?: string | null;
  approvals?: ProofApprovalRow[];
};

export type ApprovalGateState = {
  unlocked: boolean;
  approvedProofId: string | null;
  approvedVersion: number | null;
  orderStatus: string | null;
};

const ALLOWED_PROOF_MIMES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const MAX_PROOF_BYTES = 10 * 1024 * 1024;

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function safeColor(c: string): string {
  return /^#[0-9a-f]{6}$/i.test(c) ? c : "#111111";
}

function renderObjectSvg(o: DesignObject, toPx: (mm: number) => number, ox: number, oy: number): string {
  const x = ox + toPx(o.x);
  const y = oy + toPx(o.y);
  const w = toPx(o.w);
  const h = toPx(o.h);
  const rot = Number.isFinite(o.rotation) ? o.rotation : 0;

  if (o.type === "image") {
    if (!o.src.startsWith("data:image/")) return "";
    const transform = rot !== 0 ? ` transform="rotate(${rot.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})"` : "";
    return `<image href="${escapeXml(o.src)}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none"${transform} />`;
  }

  const fontSizePx = Math.max(8, toPx(o.fontSize * PT_TO_MM));
  const lines = (o.text || "").split(/\r?\n/);
  return renderMultilineTextPaths({
    lines,
    x,
    y,
    fontSize: fontSizePx,
    lineHeight: fontSizePx * 1.2,
    fill: safeColor(o.fill),
    rotation: rot,
  });
}

export type ProofRenderInput = {
  orderNumber: string;
  version: number;
  productName: string;
  widthMm: number;
  heightMm: number;
  material: string;
  quantity: number;
  canvas?: CanvasDoc | null;
};

/** Builds a visual SVG proof sheet with trim/bleed/safe guides and order metadata. */
export function buildProofSvg(input: ProofRenderInput): string {
  const sheetW = 960;
  const sheetH = 660;
  const headerH = 88;
  const footerH = 48;
  const padX = 64;
  const padY = 32;

  const bleedMm = input.canvas?.bleedMm ?? 3;
  const trimW = input.canvas?.widthMm ?? Math.max(10, input.widthMm);
  const trimH = input.canvas?.heightMm ?? Math.max(10, input.heightMm);
  const totalW = trimW + bleedMm * 2;
  const totalH = trimH + bleedMm * 2;

  const availW = sheetW - padX * 2;
  const availH = sheetH - headerH - footerH - padY * 2;
  const scale = Math.min(availW / totalW, availH / totalH);
  const toPx = (mm: number) => mm * scale;

  const boxW = toPx(totalW);
  const boxH = toPx(totalH);
  const bleedX = (sheetW - boxW) / 2;
  const bleedY = headerH + padY + (availH - boxH) / 2;
  const trimX = bleedX + toPx(bleedMm);
  const trimY = bleedY + toPx(bleedMm);
  const trimPxW = toPx(trimW);
  const trimPxH = toPx(trimH);
  const safeInset = Math.min(3, trimW * 0.1, trimH * 0.1);
  const safeX = trimX + toPx(safeInset);
  const safeY = trimY + toPx(safeInset);
  const safeW = Math.max(4, trimPxW - toPx(safeInset * 2));
  const safeH = Math.max(4, trimPxH - toPx(safeInset * 2));

  const artworkSvg = input.canvas?.objects?.length
    ? input.canvas.objects.map((o) => renderObjectSvg(o, toPx, trimX, trimY)).join("\n      ")
    : [
        renderTextPath({
          text: input.productName,
          x: trimX + trimPxW / 2,
          y: trimY + trimPxH / 2 - 12,
          fontSize: 22,
          fill: "#1c1917",
          anchor: "middle",
        }),
        renderTextPath({
          text: `${input.widthMm}x${input.heightMm} mm · ${input.material} · Qty ${input.quantity}`,
          x: trimX + trimPxW / 2,
          y: trimY + trimPxH / 2 + 16,
          fontSize: 14,
          fill: "#57534e",
          anchor: "middle",
        }),
      ].join("\n      ");

  const specLine = `${input.productName} · ${input.widthMm}×${input.heightMm} mm · ${input.material} · Qty ${input.quantity} · ${bleedMm} mm bleed`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}" viewBox="0 0 ${sheetW} ${sheetH}">
  <rect width="${sheetW}" height="${sheetH}" fill="#f5f5f4" />
  <rect x="0" y="0" width="${sheetW}" height="${headerH}" fill="#1c1917" />
  <rect x="32" y="24" width="12" height="40" fill="#ea580c" />
  ${renderTextPath({
    text: `${input.orderNumber} · PROOF v${input.version}`,
    x: 56,
    y: 42,
    fontSize: 20,
    fill: "#ffffff",
  })}
  ${renderTextPath({
    text: specLine,
    x: 56,
    y: 66,
    fontSize: 13,
    fill: "#d6d3d1",
  })}
  ${renderTextPath({
    text: "CUSTOMER PROOF PREVIEW",
    x: sheetW - 32,
    y: 48,
    fontSize: 12,
    fill: "#fb923c",
    anchor: "end",
  })}

  <rect x="${bleedX.toFixed(2)}" y="${bleedY.toFixed(2)}" width="${boxW.toFixed(2)}" height="${boxH.toFixed(2)}" fill="#ffffff" />
  ${artworkSvg}
  ${bleedMm > 0 ? `<rect x="${bleedX.toFixed(2)}" y="${bleedY.toFixed(2)}" width="${boxW.toFixed(2)}" height="${boxH.toFixed(2)}" fill="none" stroke="#e11d48" stroke-width="1.5" stroke-dasharray="6 4" />` : ""}
  <rect x="${trimX.toFixed(2)}" y="${trimY.toFixed(2)}" width="${trimPxW.toFixed(2)}" height="${trimPxH.toFixed(2)}" fill="none" stroke="#171717" stroke-width="2" />
  <rect x="${safeX.toFixed(2)}" y="${safeY.toFixed(2)}" width="${safeW.toFixed(2)}" height="${safeH.toFixed(2)}" fill="none" stroke="#16a34a" stroke-width="1.25" stroke-dasharray="5 4" />

  <rect x="0" y="${sheetH - footerH}" width="${sheetW}" height="${footerH}" fill="#e7e5e4" />
  ${renderTextPath({
    text: "Red dashed: bleed · Solid black: trim · Green dashed: safe area · Print-ready files unlock only after approval.",
    x: 32,
    y: sheetH - 19,
    fontSize: 12,
    fill: "#44403c",
  })}
</svg>`;
}

export async function renderProofPng(input: ProofRenderInput): Promise<Buffer> {
  const svg = buildProofSvg(input);
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Approval gate: print-ready files unlock ONLY once a proof is approved and order moved to production/completed. */
export async function getOrderApprovalGate(
  admin: SupabaseClient,
  orderId: string
): Promise<ApprovalGateState> {
  const [{ data: order }, { data: approvedProof }] = await Promise.all([
    admin.from("orders").select("status").eq("id", orderId).maybeSingle(),
    admin
      .from("proofs")
      .select("id, version")
      .eq("order_id", orderId)
      .eq("status", "approved")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const orderStatus = order?.status ?? null;
  const inProd = orderStatus === "production" || orderStatus === "completed";
  const unlocked = Boolean(approvedProof && inProd);

  return {
    unlocked,
    approvedProofId: approvedProof?.id ?? null,
    approvedVersion: approvedProof?.version ?? null,
    orderStatus,
  };
}

export async function getOrderProofsWithUrls(
  admin: SupabaseClient,
  orderId: string
): Promise<ProofRow[]> {
  const { data: proofRows } = await admin
    .from("proofs")
    .select("*")
    .eq("order_id", orderId)
    .order("version", { ascending: false });

  const proofs = (proofRows ?? []) as ProofRow[];
  if (proofs.length === 0) return [];

  const proofIds = proofs.map((p) => p.id);
  const { data: approvalRows } = await admin
    .from("proof_approvals")
    .select("*")
    .in("proof_id", proofIds)
    .order("created_at", { ascending: false });

  const approvalsByProof = new Map<string, ProofApprovalRow[]>();
  for (const row of (approvalRows ?? []) as ProofApprovalRow[]) {
    const list = approvalsByProof.get(row.proof_id) ?? [];
    list.push(row);
    approvalsByProof.set(row.proof_id, list);
  }

  return Promise.all(
    proofs.map(async (p) => {
      const { data: signed } = await admin.storage
        .from("proofs")
        .createSignedUrl(p.preview_path, 3600);
      return {
        ...p,
        signedUrl: signed?.signedUrl ?? null,
        approvals: approvalsByProof.get(p.id) ?? [],
      };
    })
  );
}

async function logStatusTransition(
  admin: SupabaseClient,
  orderId: string,
  fromStatus: string | null,
  toStatus: string,
  changedBy: string
) {
  await admin.from("order_status_history").insert({
    order_id: orderId,
    from_status: fromStatus,
    to_status: toStatus,
    changed_by: changedBy,
  });
}

export async function createProofVersion(params: {
  admin: SupabaseClient;
  orderId: string;
  actorId: string;
  file?: File | null;
}) {
  const { admin, orderId, actorId, file } = params;

  const { data: order } = await admin
    .from("orders")
    .select("id, order_number, status, paid_at, customer_email, order_items(*)")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) throw new Error("Order not found");
  if (!order.paid_at && order.status === "order") {
    throw new Error("Order must be paid before issuing a proof");
  }
  if (order.status === "completed") {
    throw new Error("Completed orders cannot receive new proofs");
  }

  const { data: latest } = await admin
    .from("proofs")
    .select("version")
    .eq("order_id", orderId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  const version = (latest?.version ?? 0) + 1;

  let buffer: Buffer;
  let contentType: string;
  let ext: string;

  if (file && file.size > 0) {
    if (file.size > MAX_PROOF_BYTES) {
      throw new Error("Proof file exceeds 10 MB limit");
    }
    const allowedExt = ALLOWED_PROOF_MIMES[file.type];
    if (!allowedExt) {
      throw new Error("Proof must be PNG, JPEG, WebP, or PDF");
    }
    buffer = Buffer.from(await file.arrayBuffer());
    contentType = file.type;
    ext = allowedExt;
  } else {
    const items = (order.order_items ?? []) as Array<{
      quantity: number;
      design_id: string | null;
      config: { name?: string; w?: number; h?: number; material?: string } | null;
    }>;
    const item = items[0];
    let canvas: CanvasDoc | null = null;
    if (item?.design_id) {
      const { data: design } = await admin
        .from("designs")
        .select("canvas")
        .eq("id", item.design_id)
        .maybeSingle();
      canvas = (design?.canvas as CanvasDoc | null) ?? null;
    }

    buffer = await renderProofPng({
      orderNumber: order.order_number,
      version,
      productName: item?.config?.name ?? "Custom print",
      widthMm: Number(item?.config?.w ?? canvas?.widthMm ?? 100),
      heightMm: Number(item?.config?.h ?? canvas?.heightMm ?? 100),
      material: item?.config?.material ?? "standard",
      quantity: Number(item?.quantity ?? 1),
      canvas,
    });
    contentType = "image/png";
    ext = "png";
  }

  const previewPath = `${order.order_number}/v${version}.${ext}`;
  const { error: uploadErr } = await admin.storage
    .from("proofs")
    .upload(previewPath, buffer, { contentType, upsert: true });
  if (uploadErr) {
    throw new Error(`Could not upload proof: ${uploadErr.message}`);
  }

  await admin
    .from("proofs")
    .update({ status: "superseded" })
    .eq("order_id", orderId)
    .in("status", ["pending", "changes_requested"]);

  const { data: created, error: insertErr } = await admin
    .from("proofs")
    .insert({
      order_id: orderId,
      version,
      preview_path: previewPath,
      status: "pending",
      created_by: actorId,
    })
    .select("*")
    .single();

  if (insertErr || !created) {
    throw new Error(insertErr?.message ?? "Could not create proof record");
  }

  if (order.status !== "proof") {
    await admin.from("orders").update({ status: "proof" }).eq("id", orderId);
    await logStatusTransition(admin, orderId, order.status, "proof", actorId);
  }

  if (order.customer_email) {
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    await sendEmail(
      order.customer_email,
      `Proof v${version} ready for order ${order.order_number}`,
      `<p>Proof <b>v${version}</b> for order <b>${order.order_number}</b> is ready for your review.</p>
       <p><a href="${site}/orders/${orderId}">Review and approve proof</a></p>`
    );
  }

  return created as ProofRow;
}

export async function respondToProof(params: {
  admin: SupabaseClient;
  orderId: string;
  proofId: string;
  userId: string;
  action: ApprovalAction;
  comment?: string;
}) {
  const { admin, orderId, proofId, userId, action } = params;
  const trimmedComment = params.comment?.trim() || null;

  if (action === "changes_requested" && !trimmedComment) {
    throw new Error("Please describe the changes you need before requesting a revision");
  }

  const { data: order } = await admin
    .from("orders")
    .select("id, user_id, order_number, status, customer_email, order_items(design_id)")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) throw new Error("Order not found");
  if (order.user_id !== userId) throw new Error("Forbidden");

  const { data: proof } = await admin
    .from("proofs")
    .select("id, version, status, order_id")
    .eq("id", proofId)
    .eq("order_id", orderId)
    .maybeSingle();

  if (!proof) throw new Error("Proof not found");
  if (proof.status !== "pending") {
    throw new Error(`Proof v${proof.version} is already ${proof.status.replace("_", " ")}`);
  }

  const { error: pErr } = await admin
    .from("proofs")
    .update({ status: action })
    .eq("id", proof.id)
    .eq("status", "pending");
  if (pErr) throw new Error(pErr.message);

  const { error: logErr } = await admin.from("proof_approvals").insert({
    proof_id: proof.id,
    user_id: userId,
    action,
    comment: trimmedComment,
  });
  if (logErr) throw new Error(logErr.message);

  const nextOrderStatus = action === "approved" ? "production" : "artwork";
  await admin.from("orders").update({ status: nextOrderStatus }).eq("id", orderId);
  await logStatusTransition(admin, orderId, order.status, nextOrderStatus, userId);

  if (action === "approved") {
    const designIds = ((order.order_items ?? []) as Array<{ design_id: string | null }>)
      .map((i) => i.design_id)
      .filter((id): id is string => Boolean(id));
    if (designIds.length > 0) {
      await admin.from("designs").update({ is_approved: true }).in("id", designIds);
    }
  }

  if (order.customer_email) {
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const subject =
      action === "approved"
        ? `Proof v${proof.version} approved — ${order.order_number} moved to production`
        : `Revision requested for ${order.order_number} (Proof v${proof.version})`;
    const body =
      action === "approved"
        ? `<p>You approved proof <b>v${proof.version}</b> for order <b>${order.order_number}</b>. Your job has moved to <b>production</b>.</p>`
        : `<p>Your change request for proof <b>v${proof.version}</b> on order <b>${order.order_number}</b> was logged: "${escapeXml(trimmedComment ?? "")}".</p>`;
    await sendEmail(
      order.customer_email,
      subject,
      `${body}<p><a href="${site}/orders/${orderId}">View order</a></p>`
    );
  }

  return {
    proofVersion: proof.version,
    proofStatus: action,
    orderStatus: nextOrderStatus,
  };
}
