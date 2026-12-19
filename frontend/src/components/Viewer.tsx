import { animate, useReducedMotion } from "framer-motion";
import { Maximize2, Minimize2, Scan, ZoomIn, ZoomOut } from "lucide-react";
import { type PointerEvent as ReactPointer, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { cx } from "./ui";

/** zoom 1 = fit to screen. x and y move the picture, as a fraction of its fitted size. */
export interface View { zoom: number; x: number; y: number }
export const FIT: View = { zoom: 1, x: 0, y: 0 };
const clampView = (v: View): View => {
  const zoom = Math.min(16, Math.max(1, v.zoom));
  const reach = (zoom - 1) / 2 + 0.15 * (zoom > 1 ? 1 : 0);
  return { zoom, x: Math.min(reach, Math.max(-reach, v.x)), y: Math.min(reach, Math.max(-reach, v.y)) };
};

interface Props {
  width: number;   // full-size picture dimensions, used for the shape and the overlay
  height: number;
  src: string;
  alt: string;
  after?: string;  // a second picture turns on the before/after divider
  afterAlt?: string;
  view: View;
  onView: (v: View) => void;
  overlay?: ReactNode; // SVG content in full-size pixel coordinates
  label?: string;
  cover?: boolean; // fill the box and crop, instead of showing the whole picture
  intro?: boolean; // sweep the before/after divider across once when this turns true, then leave it to the reader
  className?: string;
  children?: ReactNode;
}

export function Viewer({ width, height, src, alt, after, afterAlt, view, onView, overlay, label, cover, intro, className, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  const [full, setFull] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [split, setSplit] = useState(50);
  const [failed, setFailed] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const latest = useRef(view);
  latest.current = view;
  const still = useReducedMotion();
  const touched = useRef(false); // the reader has moved the divider, so no animation may take it back
  const ready = size.w > 0;
  const splitNow = useRef(split);
  splitNow.current = split;
  const peek = useRef<number | null>(null); // where the divider was while Space shows the original

  useEffect(() => {
    if (!intro || !after || still || !ready || touched.current) return;
    const sweep = animate(50, [50, 80, 20, 50], {
      duration: 2.8, delay: 0.5, ease: "easeInOut",
      onUpdate: (v) => { if (!touched.current) setSplit(v); },
    });
    return () => sweep.stop();
  }, [intro, after, still, ready]);

  useEffect(() => setFailed(false), [src, after]);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const scale = (cover ? Math.max : Math.min)(size.w / width, size.h / height) || 0;
  const fit = { w: width * scale, h: height * scale };

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const r = box.current!.getBoundingClientRect();
    const v = latest.current;
    const zoom = Math.min(16, Math.max(1, v.zoom * factor));
    // Keep the point under the cursor still while zooming.
    const px = ((clientX ?? r.x + r.width / 2) - r.x - r.width / 2) / (fit.w || 1);
    const py = ((clientY ?? r.y + r.height / 2) - r.y - r.height / 2) / (fit.h || 1);
    const k = zoom / v.zoom;
    onView(clampView({ zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k }));
  }, [fit.w, fit.h, onView]);

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      // Let the page scroll normally until the reader has zoomed in or holds Ctrl (also pinch on a trackpad).
      if (!e.ctrlKey && latest.current.zoom === 1) return;
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  // Full screen: the viewer fills the display (good on a projector). Esc or F leaves.
  const canFull = typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
  useEffect(() => {
    const change = () => setFull(!!root.current && document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else root.current?.requestFullscreen().catch(() => {});
  }, []);

  // Keyboard shortcuts, for the viewer under the mouse or holding focus (the ? sheet lists them).
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const mine = () => hovered.current || !!root.current?.contains(document.activeElement) || document.fullscreenElement === root.current;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !mine()) return;
      const k = e.key;
      if ((k === "f" || k === "F") && canFull) toggleFull();
      else if (k === "+" || k === "=") zoomAt(1.5);
      else if (k === "-" || k === "_") zoomAt(1 / 1.5);
      else if (k === "0") onView(FIT);
      else if (k === " " && after) {
        if (peek.current === null) { peek.current = splitNow.current; touched.current = true; setSplit(100); }
      } else if ((k === "ArrowLeft" || k === "ArrowRight") && after && !(e.target instanceof Element && e.target.closest('[role="slider"]'))) {
        touched.current = true;
        setSplit((v) => Math.min(98, Math.max(2, v + (k === "ArrowLeft" ? -5 : 5))));
      } else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " " && peek.current !== null) { setSplit(peek.current); peek.current = null; }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [after, zoomAt, onView, toggleFull, canFull]);

  const move = (e: ReactPointer) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const others = [...pointers.current.entries()].filter(([id]) => id !== e.pointerId);
    const now = { x: e.clientX, y: e.clientY };
    if (others.length) {
      const o = others[0][1];
      const was = Math.hypot(before.x - o.x, before.y - o.y), is = Math.hypot(now.x - o.x, now.y - o.y);
      if (was > 0) zoomAt(is / was, (now.x + o.x) / 2, (now.y + o.y) / 2);
    } else if (view.zoom > 1) {
      onView(clampView({ ...view, x: view.x + (now.x - before.x) / fit.w, y: view.y + (now.y - before.y) / fit.h }));
    }
    pointers.current.set(e.pointerId, now);
  };

  const frame = {
    width: fit.w, height: fit.h, left: (size.w - fit.w) / 2, top: (size.h - fit.h) / 2,
    transform: `translate(${view.x * fit.w}px, ${view.y * fit.h}px) scale(${view.zoom})`,
  };
  // The overlay is resized instead of scaled, so its lines stay thin when zoomed in.
  const marks = {
    width: fit.w * view.zoom, height: fit.h * view.zoom,
    left: size.w / 2 + view.x * fit.w - (fit.w * view.zoom) / 2, top: size.h / 2 + view.y * fit.h - (fit.h * view.zoom) / 2,
  };
  const image = (url: string, text: string) => (
    <img src={url} alt={text} draggable={false} onError={() => setFailed(true)} className="absolute max-w-none select-none" style={{ ...frame, imageRendering: view.zoom * scale > 3 ? "pixelated" : "auto" }} />
  );

  return (
    <div ref={root} onPointerEnter={() => { hovered.current = true; }} onPointerLeave={() => { hovered.current = false; }}
      className={cx("relative overflow-hidden rounded-xl border border-line bg-[#04060a]", className, full && "!h-full !rounded-none !border-0")}>
      <div ref={box} className={cx("absolute inset-0", view.zoom > 1 ? "cursor-grab touch-none active:cursor-grabbing" : "touch-pan-y")}
        onPointerDown={(e) => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (view.zoom > 1) e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move} onPointerUp={(e) => pointers.current.delete(e.pointerId)} onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onPointerLeave={(e) => pointers.current.delete(e.pointerId)}
        onDoubleClick={(e) => (view.zoom > 1 ? onView(FIT) : zoomAt(3, e.clientX, e.clientY))}>
        {size.w > 0 && image(src, alt)}
        {size.w > 0 && after && <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>{image(after, afterAlt ?? "After processing")}</div>}
        {overlay && size.w > 0 && (
          <svg viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute max-w-none overflow-visible" style={marks}>{overlay}</svg>
        )}
      </div>
      {after && <Divider split={split} onSplit={(v) => { touched.current = true; setSplit(v); }} box={box} />}
      {failed && <p role="alert" className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-soft">This picture could not be loaded. Check that the backend is running, then reload the page.</p>}
      {label && <span className="glass-ios absolute top-3 left-3 rounded-full px-3 py-1 text-sm font-medium">{label}</span>}
      {children}
      <div className="glass-ios absolute right-3 bottom-3 flex items-center gap-0.5 rounded-full p-1">
        <IconButton label="Zoom out (-)" onClick={() => zoomAt(1 / 1.5)} disabled={view.zoom <= 1}><ZoomOut size={18} /></IconButton>
        <span className="readout w-12 text-center text-[13px]" title="1x fits the screen">{view.zoom.toFixed(1)}x</span>
        <IconButton label="Zoom in (+)" onClick={() => zoomAt(1.5)} disabled={view.zoom >= 16}><ZoomIn size={18} /></IconButton>
        <IconButton label="Fit the whole picture (0)" onClick={() => onView(FIT)} disabled={view.zoom === 1}><Scan size={17} /></IconButton>
        {canFull && (
          <IconButton label={full ? "Leave full screen (F)" : "Full screen (F)"} onClick={toggleFull}>{full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</IconButton>
        )}
      </div>
    </div>
  );
}

function IconButton({ label, children, ...rest }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} {...rest} className="grid size-9 place-items-center rounded-full text-soft transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-35">{children}</button>;
}

function Divider({ split, onSplit, box }: { split: number; onSplit: (v: number) => void; box: React.RefObject<HTMLDivElement | null> }) {
  const set = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    onSplit(Math.min(98, Math.max(2, ((clientX - r.x) / r.width) * 100)));
  };
  return (
    <>
      <span className="glass-ios pointer-events-none absolute top-3 left-3 rounded-full px-3 py-1 text-sm font-medium text-sodium">Before</span>
      <span className="glass-ios pointer-events-none absolute top-3 right-3 rounded-full px-3 py-1 text-sm font-medium text-ink">After</span>
      <div role="slider" tabIndex={0} aria-label="Before and after divider" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e.clientX)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -2, ArrowRight: 2, PageDown: -10, PageUp: 10 }[e.key];
          if (step) { e.preventDefault(); onSplit(Math.min(98, Math.max(2, split + step))); }
        }}
        className="absolute inset-y-0 z-10 flex w-11 -translate-x-1/2 cursor-ew-resize touch-none justify-center" style={{ left: `${split}%` }}>
        <span className="h-full w-0.5 bg-white/90" />
        <span className="absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border-2 border-white/90 bg-white/15 shadow-[inset_0_1px_0.5px_rgb(255_255_255/0.6),0_6px_20px_rgb(0_0_0/0.5)] backdrop-blur-md">
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="white" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></svg>
        </span>
      </div>
    </>
  );
}

/** Keeps the picture's shape while limiting how tall it can get. */
export const viewerHeight = "h-[min(62vh,96vw)] sm:h-[clamp(20rem,62vh,46rem)]";
