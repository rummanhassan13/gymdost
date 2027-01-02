"use client";
import { useEffect, useRef, useState } from "react";
import { fmtDate, num } from "@/lib/format";

/** One number a day as bars. The line above says the figures of the day under the pointer, or the total. */
export function DayChart({ title, unit, days }: { title: string; unit: [one: string, many: string]; days: { day: string; n: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  // Drawn at the size it is shown, so the words stay readable on a phone
  const box = useRef<HTMLElement>(null), [W, setW] = useState(560);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const H = 170, left = 34, top = 10, floor = H - 24, step = (W - left) / days.length, wide = Math.min(26, Math.max(2, step - Math.min(4, step * 0.3)));
  const most = Math.max(...days.map((d) => d.n)), max = Math.max(4, Math.ceil(most / 2) * 2), y = (n: number) => top + (floor - top) * (1 - n / max);
  const total = days.reduce((a, d) => a + d.n, 0), count = (n: number) => `${num(n)} ${n === 1 ? unit[0] : unit[1]}`;
  const every = days.length <= 7 ? 1 : days.length <= 31 ? (W < 420 ? 10 : 5) : (W < 420 ? 30 : 15);
  const picked = at === null ? null : days[at];
  return (
    <figure ref={box} className="min-w-0">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 text-sm"><span className="font-semibold">{title}</span><span className="num text-ink-2">{picked ? `${fmtDate(picked.day)}: ${count(picked.n)}` : `${count(total)} in ${days.length} days`}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${title}, ${count(total)} in ${days.length} days`} onPointerLeave={() => setAt(null)}>
        {[0, max / 2, max].map((t) => <g key={t}><line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke="var(--color-line)" /><text x={left - 7} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--color-ink-3)">{num(t)}</text></g>)}
        {days.map((d, i) => {
          const x = left + i * step, mid = x + step / 2, tall = floor - y(d.n), r = Math.min(4, tall, wide / 2);
          return (
            <g key={d.day} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              <rect x={x} y={top} width={step} height={floor - top} fill="transparent" />
              {tall > 0 && <path d={`M${mid - wide / 2},${floor} v${r - tall} q0,${-r} ${r},${-r} h${wide - 2 * r} q${r},0 ${r},${r} V${floor} Z`} fill="var(--color-iron-3)" opacity={at === null || at === i ? 1 : 0.45} />}
              {(days.length - 1 - i) % every === 0 && <text x={Math.min(mid, W - 20)} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--color-ink-3)">{fmtDate(d.day)}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
