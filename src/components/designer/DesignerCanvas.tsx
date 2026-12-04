"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type Konva from "konva";
import { Image as KonvaImage, Layer, Rect, Stage, Text, Transformer } from "react-konva";
import {
  FONTS,
  geometryIssues,
  rotatedBounds,
  type CanvasDoc,
  type DesignObject,
  type ImageObject,
  type TemplateData,
  type TextObject,
} from "@/lib/designer";
import {
  LINE_HEIGHT,
  PT_TO_MM,
  fitText,
  layoutText,
  type MeasureEm,
  type TextLayout,
} from "@/lib/fitText";

// ---------- measuring (browser canvas, cached) ----------
let ctx: CanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();
const measure: MeasureEm = (line, family) => {
  const key = `${family}|${line}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return line.length * 0.55;
  ctx.font = `100px ${family}`;
  const value = ctx.measureText(line).width / 100;
  if (cache.size > 5000) cache.clear();
  cache.set(key, value);
  return value;
};

// ---------- helpers ----------
type KEvt = Konva.KonvaEventObject<Event>;
type TBox = { x: number; y: number; width: number; height: number; rotation: number };
type Resolved = { o: DesignObject; layout?: TextLayout };
type Patch = Partial<{
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  fontSize: number;
  fontFamily: string;
  fill: string;
}>;
type Handlers = {
  onClick: () => void;
  onTap: () => void;
  onDragMove: (e: KEvt) => void;
  onDragEnd: (e: KEvt) => void;
  onTransformEnd: (e: KEvt) => void;
};

const MIN_MM = 3;
const MAX_IMG_PX = 1600;
const MAX_IMG_CHARS = 1_500_000;
const MAX_OBJECTS = 20;

const btn =
  "rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50";
const primary =
  "w-full rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50";
const field =
  "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm";

function readImage(file: File): Promise<{ src: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_IMG_PX / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const type = file.type === "image/png" ? "image/png" : "image/jpeg";
      resolve({ src: c.toDataURL(type, 0.85), width: c.width, height: c.height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image."));
    };
    img.src = url;
  });
}

function ImageNode({
  o,
  setNode,
  handlers,
}: {
  o: ImageObject;
  setNode: (id: string, n: Konva.Node | null) => void;
  handlers: Handlers;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const i = new window.Image();
    i.onload = () => setImg(i);
    i.src = o.src;
  }, [o.src]);
  if (!img) return null;
  return (
    <KonvaImage
      ref={(n) => setNode(o.id, n)}
      image={img}
      x={o.x}
      y={o.y}
      width={o.w}
      height={o.h}
      rotation={o.rotation}
      draggable
      {...handlers}
    />
  );
}

// ---------- editor ----------
export default function DesignerCanvas({
  productName,
  productSlug,
  defaultMaterial,
  template,
}: {
  productName: string;
  productSlug: string;
  defaultMaterial: string;
  template: TemplateData;
}) {
  const sp = useSearchParams();
  const { id: templateId, widthMm: W, heightMm: H, bleedMm: B, printArea: pa, placeholders } = template;

  const [objects, setObjects] = useState<DesignObject[]>(() =>
    placeholders.map((p) => ({
      id: `ph-${p.key}`,
      type: "text" as const,
      text: p.key === "number" ? "123" : `Your ${p.key}`,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      rotation: 0,
      fontSize: p.maxFont,
      fontFamily: FONTS[0].value,
      fill: "#111111",
      placeholderKey: p.key,
    })),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guides, setGuides] = useState(true);
  const [name, setName] = useState(`${productName} design`);
  const [designId, setDesignId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [ppm, setPpm] = useState(3); // screen pixels per mm

  const wrapRef = useRef<HTMLDivElement>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const nodes = useRef<Record<string, Konva.Node>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const totalW = W + 2 * B;
  const totalH = H + 2 * B;

  // Fit the canvas to its container and the window height.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const byW = (el.clientWidth - 24) / totalW;
      // MOBILE FIX: 0.6 (was 0.72) leaves room for the controls on a phone
      const byH = (window.innerHeight * 0.6) / totalH;
      setPpm(Math.max(1, Math.min(byW, byH, 8)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [totalW, totalH]);

  // Resolve template fields (shrink-to-fit) and free text (auto height).
  const resolved = useMemo<Resolved[]>(
    () =>
      objects.map((o): Resolved => {
        if (o.type !== "text") return { o };
        const ph = placeholders.find((p) => p.key === o.placeholderKey);
        if (ph) {
          const layout = fitText(o.text, ph, ph, o.fontFamily, measure);
          return { o: { ...o, fontSize: layout.fontSize }, layout };
        }
        const layout = layoutText(o.text, o.w, Infinity, o.fontSize, 0, o.fontFamily, measure);
        return { o: { ...o, h: layout.height }, layout };
      }),
    [objects, placeholders],
  );

  const issues = useMemo(() => {
    const list: string[] = [];
    for (const r of resolved) {
      if (r.o.type === "text" && r.o.placeholderKey && r.layout && !r.layout.fits) {
        list.push(`"${r.o.placeholderKey}" is too long to fit, even at the smallest size.`);
      }
    }
    list.push(
      ...geometryIssues(
        resolved.map((r) => r.o),
        pa,
        placeholders,
      ),
    );
    return list;
  }, [resolved, pa, placeholders]);

  const selected = resolved.find((r) => r.o.id === selectedId)?.o;
  const selectedFree = selected && !(selected.type === "text" && selected.placeholderKey);

  // Attach the transformer to the selected (non-template) object.
  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const node = selectedId && selectedFree ? nodes.current[selectedId] : undefined;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selectedId, selectedFree, resolved]);

  const patch = (id: string, changes: Patch) =>
    setObjects((prev) => prev.map((p) => (p.id === id ? ({ ...p, ...changes } as DesignObject) : p)));

  const remove = (id: string) => {
    setObjects((prev) => prev.filter((p) => p.id !== id));
    setSelectedId(null);
  };

  // Delete key removes the selected free object (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId && selectedFree) {
        remove(selectedId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, selectedFree]);

  const setNode = (id: string, n: Konva.Node | null) => {
    if (n) nodes.current[id] = n;
    else delete nodes.current[id];
  };

  // Keep a dragged object inside the print area (works with rotation).
  const clampToArea = (node: Konva.Node, o: DesignObject) => {
    const b = rotatedBounds(node.x(), node.y(), o.w, o.h, (node.rotation() * Math.PI) / 180);
    const dx = b.minX < pa.x ? pa.x - b.minX : b.maxX > pa.x + pa.w ? pa.x + pa.w - b.maxX : 0;
    const dy = b.minY < pa.y ? pa.y - b.minY : b.maxY > pa.y + pa.h ? pa.y + pa.h - b.maxY : 0;
    if (dx || dy) node.position({ x: node.x() + dx, y: node.y() + dy });
  };

  // Block resizing and rotating beyond the print area.
  const boundBox = (oldBox: TBox, newBox: TBox): TBox => {
    const b = rotatedBounds(newBox.x, newBox.y, newBox.width, newBox.height, newBox.rotation);
    const tol = 0.5;
    const outside =
      b.minX < (B + pa.x) * ppm - tol ||
      b.minY < (B + pa.y) * ppm - tol ||
      b.maxX > (B + pa.x + pa.w) * ppm + tol ||
      b.maxY > (B + pa.y + pa.h) * ppm + tol;
    return outside || newBox.width < 8 ? oldBox : newBox;
  };

  const handlersFor = (o: DesignObject): Handlers => ({
    onClick: () => setSelectedId(o.id),
    onTap: () => setSelectedId(o.id),
    onDragMove: (e) => clampToArea(e.target, o),
    onDragEnd: (e) => patch(o.id, { x: e.target.x(), y: e.target.y() }),
    onTransformEnd: (e) => {
      const node = e.target;
      const sx = node.scaleX();
      const sy = node.scaleY();
      node.scaleX(1);
      node.scaleY(1);
      patch(o.id, {
        x: node.x(),
        y: node.y(),
        rotation: node.rotation(),
        w: Math.max(MIN_MM, o.w * sx),
        ...(o.type === "image" ? { h: Math.max(MIN_MM, o.h * sy) } : {}),
      });
    },
  });

  const addText = () => {
    if (objects.length >= MAX_OBJECTS) return setMessage({ ok: false, text: "Object limit reached." });
    const w = Math.min(pa.w * 0.7, 60);
    const fontSize = 12;
    const layout = layoutText("Your text", w, Infinity, fontSize, 0, FONTS[0].value, measure);
    const obj: TextObject = {
      id: crypto.randomUUID(),
      type: "text",
      text: "Your text",
      x: pa.x + (pa.w - w) / 2,
      y: pa.y + Math.max(0, (pa.h - layout.height) / 2),
      w,
      h: layout.height,
      rotation: 0,
      fontSize,
      fontFamily: FONTS[0].value,
      fill: "#111111",
    };
    setObjects((prev) => [...prev, obj]);
    setSelectedId(obj.id);
    setMessage(null);
  };

  const addImage = async (file: File) => {
    if (objects.length >= MAX_OBJECTS) return setMessage({ ok: false, text: "Object limit reached." });
    try {
      const { src, width, height } = await readImage(file);
      if (src.length > MAX_IMG_CHARS) {
        return setMessage({ ok: false, text: "That image is too large. Try a smaller or JPEG version." });
      }
      const ratio = width / height;
      let w = pa.w * 0.6;
      let h = w / ratio;
      if (h > pa.h * 0.6) {
        h = pa.h * 0.6;
        w = h * ratio;
      }
      const obj: ImageObject = {
        id: crypto.randomUUID(),
        type: "image",
        src,
        x: pa.x + (pa.w - w) / 2,
        y: pa.y + (pa.h - h) / 2,
        w,
        h,
        rotation: 0,
      };
      setObjects((prev) => [...prev, obj]);
      setSelectedId(obj.id);
      setMessage(null);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Could not add the image." });
    }
  };

  const sendToBack = (id: string) =>
    setObjects((prev) => {
      const o = prev.find((p) => p.id === id);
      return o ? [o, ...prev.filter((p) => p.id !== id)] : prev;
    });

  const save = async () => {
    setSaving(true);
    setMessage(null);
    const doc: CanvasDoc = {
      version: 1,
      templateId,
      widthMm: W,
      heightMm: H,
      bleedMm: B,
      objects: resolved.map((r) => r.o),
    };
    try {
      const res = await fetch("/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: designId, templateId, name, canvas: doc }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: data.error ?? "Could not save the design." });
      } else {
        setDesignId(data.id);
        setMessage({ ok: true, text: "Design saved to your account." });
      }
    } catch {
      setMessage({ ok: false, text: "Network error. Try saving again." });
    }
    setSaving(false);
  };

  const stroke = 1 / ppm; // 1 screen pixel, in mm

  return (
    // MOBILE FIX 1: an explicit single column stops the Stage's fixed pixel width
    // from stretching the grid on small screens.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* Canvas */}
      {/* MOBILE FIX 2: min-w-0 lets this column shrink below its content width */}
      <div className="min-w-0">
        {/* MOBILE FIX 3: w-full keeps the measured width equal to the column width */}
        <div
          ref={wrapRef}
          className="flex w-full justify-center overflow-auto rounded-xl border border-neutral-200 bg-neutral-100 p-3"
        >
          <Stage
            width={totalW * ppm}
            height={totalH * ppm}
            scaleX={ppm}
            scaleY={ppm}
            onMouseDown={(e) => e.target === e.target.getStage() && setSelectedId(null)}
            onTouchStart={(e) => e.target === e.target.getStage() && setSelectedId(null)}
          >
            <Layer x={B} y={B} listening={false}>
              <Rect x={-B} y={-B} width={totalW} height={totalH} fill={guides ? "#fde8e8" : "#ffffff"} />
              <Rect x={0} y={0} width={W} height={H} fill="#ffffff" />
            </Layer>

            <Layer x={B} y={B}>
              {resolved.map(({ o, layout }) => {
                if (o.type === "image") {
                  return <ImageNode key={o.id} o={o} setNode={setNode} handlers={handlersFor(o)} />;
                }
                const isField = Boolean(o.placeholderKey);
                const ph = placeholders.find((p) => p.key === o.placeholderKey);
                return (
                  <Text
                    key={o.id}
                    ref={(n) => setNode(o.id, n)}
                    x={o.x}
                    y={o.y}
                    width={o.w}
                    height={o.h}
                    rotation={o.rotation}
                    text={(layout?.lines ?? [o.text]).join("\n")}
                    fontSize={o.fontSize * PT_TO_MM}
                    fontFamily={o.fontFamily}
                    fill={o.fill}
                    align={isField ? "center" : "left"}
                    verticalAlign={isField ? "middle" : "top"}
                    lineHeight={LINE_HEIGHT}
                    letterSpacing={(ph?.tracking ?? 0) * PT_TO_MM}
                    wrap="none"
                    draggable={!isField}
                    listening={!isField}
                    {...handlersFor(o)}
                  />
                );
              })}
              <Transformer
                ref={trRef}
                rotateEnabled
                flipEnabled={false}
                keepRatio={selected?.type === "image"}
                enabledAnchors={
                  selected?.type === "text"
                    ? ["middle-left", "middle-right"]
                    : ["top-left", "top-right", "bottom-left", "bottom-right"]
                }
                rotationSnaps={[0, 90, 180, 270]}
                boundBoxFunc={boundBox}
                anchorSize={10}
                borderStroke="#ea580c"
                anchorStroke="#ea580c"
              />
            </Layer>

            {guides && (
              <Layer x={B} y={B} listening={false}>
                {B > 0 && (
                  <Rect x={-B} y={-B} width={totalW} height={totalH} stroke="#e11d48" strokeWidth={stroke} dash={[2, 2]} />
                )}
                <Rect x={0} y={0} width={W} height={H} stroke="#171717" strokeWidth={stroke} />
                <Rect x={pa.x} y={pa.y} width={pa.w} height={pa.h} stroke="#16a34a" strokeWidth={stroke} dash={[2, 2]} />
                {placeholders.map((p) => (
                  <Rect key={p.key} x={p.x} y={p.y} width={p.w} height={p.h} stroke="#f97316" strokeWidth={stroke} dash={[1.5, 1.5]} />
                ))}
              </Layer>
            )}
          </Stage>
        </div>
        <p className="mt-2 text-xs text-neutral-500">
          {W} × {H} mm, {B} mm bleed, {template.dpi} dpi. Red: bleed edge. Black: trim. Green: safe area.
          Orange: template fields.
        </p>
      </div>

      {/* Panel */}
      {/* MOBILE FIX 4: min-w-0 so long inputs cannot widen the panel */}
      <aside className="min-w-0 space-y-5 rounded-xl border border-neutral-200 bg-white p-4">
        <div>
          <h2 className="mb-2 text-sm font-semibold">Template fields</h2>
          <div className="space-y-3">
            {placeholders.map((p) => {
              const r = resolved.find((x) => x.o.id === `ph-${p.key}`);
              const o = r?.o as TextObject | undefined;
              return (
                <label key={p.key} className="block text-sm">
                  <span className="mb-1 block text-neutral-600">{p.key}</span>
                  <input
                    className={field}
                    value={o?.text ?? ""}
                    maxLength={200}
                    onChange={(e) => patch(`ph-${p.key}`, { text: e.target.value })}
                  />
                  {r?.layout && !r.layout.fits && (
                    <span className="mt-1 block text-xs text-red-600">Too long. Shorten the text.</span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={addText}>
            Add text
          </button>
          <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
            Add image
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addImage(f);
              e.target.value = "";
            }}
          />
        </div>

        {selected && selectedFree && (
          <div className="space-y-3 border-t border-neutral-200 pt-4">
            <h2 className="text-sm font-semibold">{selected.type === "text" ? "Selected text" : "Selected image"}</h2>
            {selected.type === "text" && (
              <>
                <textarea
                  className={field}
                  rows={3}
                  maxLength={500}
                  value={selected.text}
                  onChange={(e) => patch(selected.id, { text: e.target.value })}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-sm">
                    <span className="mb-1 block text-neutral-600">Size (pt)</span>
                    <input
                      type="number"
                      className={field}
                      min={4}
                      max={200}
                      step={0.5}
                      value={selected.fontSize}
                      onChange={(e) => patch(selected.id, { fontSize: Math.min(200, Math.max(4, Number(e.target.value) || 12)) })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-neutral-600">Colour</span>
                    <input
                      type="color"
                      className="h-[38px] w-full rounded-lg border border-neutral-300 bg-white p-1"
                      value={selected.fill}
                      onChange={(e) => patch(selected.id, { fill: e.target.value })}
                    />
                  </label>
                </div>
                <select
                  className={field}
                  value={selected.fontFamily}
                  onChange={(e) => patch(selected.id, { fontFamily: e.target.value })}
                >
                  {FONTS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </>
            )}
            <div className="flex gap-2">
              <button type="button" className={btn} onClick={() => sendToBack(selected.id)}>
                Send to back
              </button>
              <button type="button" className={btn} onClick={() => remove(selected.id)}>
                Delete
              </button>
            </div>
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
          Show guides
        </label>

        <div className="space-y-3 border-t border-neutral-200 pt-4">
          <label className="block text-sm">
            <span className="mb-1 block text-neutral-600">Design name</span>
            <input className={field} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          {issues.length > 0 && (
            <ul className="space-y-1 text-xs text-red-600">
              {issues.slice(0, 3).map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
          <button type="button" className={primary} disabled={saving || issues.length > 0} onClick={save}>
            {saving ? "Saving…" : designId ? "Save changes" : "Save design"}
          </button>
          {designId && (
            <Link
              href={`/checkout/${productSlug}?${new URLSearchParams({
                w: sp.get("w") || String(W),
                h: sp.get("h") || String(H),
                material: sp.get("material") || defaultMaterial,
                qty: sp.get("qty") || "1",
                design: designId,
              }).toString()}`}
              className="block w-full rounded-lg bg-neutral-900 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-neutral-800"
            >
              Continue to checkout →
            </Link>
          )}
          {message && (
            <p className={`text-sm ${message.ok ? "text-green-700" : "text-red-600"}`} role="status">
              {message.text}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}