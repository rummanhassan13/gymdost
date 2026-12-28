"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { usePhone } from "./phone/use-phone";

type Props = { counts: number[]; currentHour: number; avg: number[] };
/** Most gyms open around 5 am. Show the night too when somebody came then, so the bars add up to the total. */
function scale({ counts, currentHour, avg }: Props) {
  const from = Math.min(5, ...counts.map((n, h) => (n > 0 || avg[h] > 0 || h === currentHour ? h : 5)));
  const hours = counts.map((_, h) => h).filter((h) => h >= from);
  return { hours, max: Math.ceil(Math.max(4, ...hours.map((h) => Math.max(counts[h], avg[h]))) / 2) * 2 };
}
const usually = (n: number) => (n > 0 && n < 1 ? "under 1" : n.toFixed(0));

/** Check-ins per hour, with what is usual at that hour. */
export function HourChart(p: Props) { return usePhone() ? <PhoneChart {...p} /> : <WideChart {...p} />; }

const clock = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`;
/**
 * The same chart for a narrow screen: drawn at the size it is shown, so the words stay readable, and one line above it
 * says the figures of the hour under your finger (this hour, until you touch it).
 */
function PhoneChart({ counts, currentHour, avg }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(320), [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const { hours, max } = scale({ counts, currentHour, avg });
  const H = 172, left = 10 + 8 * String(max).length, top = 10, floor = H - 26, step = (W - left) / hours.length, wide = Math.min(26, step - 4);
  const every = step * 3 < 40 ? 6 : 3;
  const y = (v: number) => top + (floor - top) * (1 - v / max);
  const at = picked !== null && hours.includes(picked) ? picked : currentHour;
  const pick = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); setPicked(hours[Math.max(0, Math.min(hours.length - 1, Math.floor((e.clientX - r.left - left) / step)))]); };
  const spoken = hours.filter((h) => counts[h] > 0).map((h) => `${clock(h)} ${counts[h]}`).join(", ");
  return (
    <div ref={box}>
      <p className="mb-2 flex items-baseline justify-between gap-3 text-[14px] leading-snug">
        <span className="font-medium">{clock(at)} to {clock(at + 1)}</span>
        <span className="num text-ink-2">{at <= currentHour && <><span className="font-semibold text-ink">{counts[at]}</span> {at === currentHour ? "so far" : "came"} · </>}usually {usually(avg[at])}</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`Check-ins per hour today, compared with the usual number. ${spoken || "Nobody yet"}.`} style={{ touchAction: "pan-y" }} onPointerDown={pick} onPointerMove={pick}>
        <rect x={left + hours.indexOf(at) * step} y={top - 6} width={step} height={floor - top + 6} rx="4" fill="#f3f6f5" />
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke="#dde4e2" />
            <text x={left - 7} y={y(t) + 4.5} textAnchor="end" fontSize="13" fill="#5c6b70">{t}</text>
          </g>
        ))}
        {hours.map((h, i) => {
          const mid = left + (i + 0.5) * step, tall = floor - y(counts[h]), now = h === currentHour, r = Math.min(4, tall, wide / 2);
          return (
            <g key={h}>
              {tall > 0 && <path d={`M${mid - wide / 2},${floor} v${r - tall} q0,${-r} ${r},${-r} h${wide - 2 * r} q${r},0 ${r},${r} V${floor} Z`} fill={now ? "#f2a900" : "#34454d"} />}
              {avg[h] > 0 && <line x1={mid - step / 2 + 1} x2={mid + step / 2 - 1} y1={y(avg[h])} y2={y(avg[h])} stroke={h > currentHour ? "#7b8a8f" : "#18252b"} strokeWidth="2" strokeDasharray={h > currentHour ? "3 2" : undefined} />}
              {/* "now" needs room, so the hours right beside it keep quiet */}
              {(now || (h % every === 0 && Math.abs(h - currentHour) * step > 38)) && <text x={Math.min(mid, W - 14)} y={H - 7} textAnchor="middle" fontSize="13" fill={now ? "#18252b" : "#5c6b70"} fontWeight={now ? 600 : 400}>{now ? "now" : clock(h)}</text>}
            </g>
          );
        })}
      </svg>
      <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-3 rounded-sm bg-iron-3" /> Today</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-3 bg-iron" /> Usual, over the last 30 days</span>
      </p>
    </div>
  );
}

/**
 * Single-series bar chart: check-ins per hour. One hue (iron) for magnitude;
 * the current hour is marked with marigold plus a text label, never colour alone.
 */
function WideChart({ counts, currentHour, avg }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const { hours, max } = scale({ counts, currentHour, avg });
  const W = 640;
  const H = 180;
  const pad = { l: 28, r: 8, t: 12, b: 26 };
  const bw = (W - pad.l - pad.r) / hours.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), max];
  const label = (h: number) => (h === 12 ? "12p" : h === 0 ? "12a" : h > 12 ? `${h - 12}p` : `${h}a`);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Check-ins per hour today, compared with the usual number">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#dde4e2" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#5c6b70">
              {t}
            </text>
          </g>
        ))}
        {hours.map((h, i) => {
          const x = pad.l + i * bw;
          const v = counts[h];
          const top = y(v);
          const bH = Math.max(0, H - pad.b - top);
          const isNow = h === currentHour;
          const future = h > currentHour;
          return (
            <g key={h} onMouseEnter={() => setHover(h)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(h)} onBlur={() => setHover(null)} tabIndex={0}>
              <rect x={x} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              {bH > 0 && (
                <path
                  d={`M${x + 2},${H - pad.b} V${top + 4} q0,-4 4,-4 h${bw - 12} q4,0 4,4 V${H - pad.b} Z`}
                  fill={isNow ? "#f2a900" : "#34454d"}
                  opacity={hover === null || hover === h ? 1 : 0.55}
                />
              )}
              {/* what is usual at this hour */}
              <line x1={x + 3} x2={x + bw - 3} y1={y(avg[h])} y2={y(avg[h])} stroke={future ? "#9aa8ac" : "#18252b"} strokeWidth="2" strokeDasharray={future ? "3 2" : undefined} />
              {(h % 3 === 0 || isNow) && (
                <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill={isNow ? "#18252b" : "#5c6b70"} fontWeight={isNow ? 600 : 400}>
                  {isNow ? "now" : label(h)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-lg bg-iron px-2.5 py-1.5 text-xs text-white shadow" style={{ left: `${((hours.indexOf(hover) + 0.5) / hours.length) * 92 + 4}%`, transform: "translateX(-50%)" }}>
          <p className="font-medium">
            {label(hover)}–{label((hover + 1) % 24)}
          </p>
          <p>
            Today {hover > currentHour ? "—" : counts[hover]} · usual {usually(avg[hover])}
          </p>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-3 rounded-sm bg-iron-3" /> Today
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-3 bg-iron" /> Usual, over the last 30 days
        </span>
      </div>
    </div>
  );
}
