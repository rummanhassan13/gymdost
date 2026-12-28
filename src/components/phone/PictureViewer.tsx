"use client";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useCloseOnBack } from "./use-phone";

const MOST = 6, SLOP = 10;
interface View { s: number; x: number; y: number }

/** One picture over the whole screen. Pinch or double tap to zoom, drag to move, X, Escape or Back to close. */
export function PictureViewer({ src, alt, caption, onClose }: { src: string; alt: string; /** Under the picture: what to compare it with */ caption?: ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null), close = useRef<HTMLButtonElement>(null);
  const [v, setV] = useState<View>({ s: 1, x: 0, y: 0 });
  const [moving, setMoving] = useState(false); // follows the fingers exactly, glides after a double tap or a button
  const now = useRef(v);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ v: View; mx: number; my: number; d: number; moved: boolean } | null>(null);
  const tap = useRef<{ t: number; x: number; y: number } | null>(null);
  useCloseOnBack(onClose);
  useEffect(() => { close.current?.focus({ preventScroll: true }); }, []);

  /** Keeps the picture on the screen: it can only be moved as far as it sticks out. */
  const put = (n: View) => {
    const b = box.current, i = img.current;
    const s = Math.min(MOST, Math.max(1, n.s));
    let mx = 0, my = 0;
    if (b && i?.naturalWidth) {
      const fit = Math.min(b.clientWidth / i.naturalWidth, b.clientHeight / i.naturalHeight);
      mx = Math.max(0, (i.naturalWidth * fit * s - b.clientWidth) / 2); my = Math.max(0, (i.naturalHeight * fit * s - b.clientHeight) / 2);
    }
    now.current = { s, x: Math.min(mx, Math.max(-mx, n.x)), y: Math.min(my, Math.max(-my, n.y)) };
    setV(now.current);
  };
  /** Zooms so that the point under (x, y), measured from the middle, stays where it is. */
  const zoomAt = (from: View, s: number, x: number, y: number, tx = x, ty = y) => {
    const to = Math.min(MOST, Math.max(1, s));
    put({ s: to, x: tx - ((x - from.x) / from.s) * to, y: ty - ((y - from.y) / from.s) * to });
  };
  const middle = () => {
    const r = box.current!.getBoundingClientRect(), p = [...fingers.current.values()];
    const [a, b = a] = p;
    return { mx: (a.x + b.x) / 2 - r.left - r.width / 2, my: (a.y + b.y) / 2 - r.top - r.height / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const begin = (moved: boolean) => { start.current = fingers.current.size ? { v: now.current, ...middle(), moved } : null; };

  const down = (e: PointerEvent) => {
    if (e.button > 0 || fingers.current.size > 1) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already lifted: it only matters for fingers that leave the picture */ }
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    begin(fingers.current.size > 1);
    setMoving(true);
  };
  const move = (e: PointerEvent) => {
    const o = start.current;
    if (!o || !fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = middle();
    if (!o.moved && Math.hypot(m.mx - o.mx, m.my - o.my) < SLOP) return;
    o.moved = true;
    zoomAt(o.v, fingers.current.size > 1 && o.d ? (o.v.s * m.d) / o.d : o.v.s, o.mx, o.my, m.mx, m.my);
  };
  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    const o = start.current;
    begin(true); // the finger that stays goes on from here
    if (fingers.current.size) return;
    setMoving(false);
    if (!o || o.moved || e.type === "pointercancel") { tap.current = null; return; }
    const last = tap.current, at = { t: e.timeStamp, x: o.mx, y: o.my };
    if (last && at.t - last.t < 320 && Math.hypot(at.x - last.x, at.y - last.y) < 40) {
      tap.current = null;
      if (now.current.s > 1.05) put({ s: 1, x: 0, y: 0 });
      else {
        // Fills the width when the picture is tall and narrow, as screenshots are
        const b = box.current!, i = img.current!, fit = i.naturalWidth ? Math.min(b.clientWidth / i.naturalWidth, b.clientHeight / i.naturalHeight) : 0;
        zoomAt(now.current, Math.max(2.2, fit ? b.clientWidth / (i.naturalWidth * fit) : 0), at.x, at.y);
      }
    } else tap.current = at;
  };
  const step = (by: number) => zoomAt(now.current, now.current.s * by, 0, 0);
  const round = "flex size-12 items-center justify-center rounded-full bg-white/12 text-white active:bg-white/25 disabled:opacity-35";

  return (
    <div data-sheet="" role="dialog" aria-modal="true" aria-label={alt} className="screen-in fixed inset-0 z-50 flex flex-col bg-[#0f181c] text-white"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div ref={box} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="picture">
        {/* eslint-disable-next-line @next/next/no-img-element -- private picture, must not pass through the image optimiser */}
        <img ref={img} src={src} alt={alt} draggable={false} className={`size-full object-contain ${moving ? "" : "transition-transform duration-200 motion-reduce:transition-none"}`} style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.s})` }} />
      </div>
      <button ref={close} type="button" onClick={onClose} aria-label="Close the picture" className={`${round} absolute right-3 !bg-[#0f181c]/80`} style={{ top: "calc(10px + env(safe-area-inset-top))" }}><X size={22} /></button>
      <div className="flex items-center gap-2 px-4 pt-3" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>
        <div className="min-w-0 flex-1 text-[15px] leading-snug">{caption}</div>
        <button type="button" className={round} disabled={v.s <= 1} onClick={() => step(1 / 1.6)} aria-label="Zoom out"><ZoomOut size={21} /></button>
        <button type="button" className={round} disabled={v.s >= MOST} onClick={() => step(1.6)} aria-label="Zoom in"><ZoomIn size={21} /></button>
      </div>
    </div>
  );
}
