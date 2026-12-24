"use client";

import { useState } from "react";

/**
 * Single-series bar chart: check-ins per hour. One hue (iron) for magnitude;
 * the current hour is marked with marigold plus a text label, never colour alone.
 */
export function HourChart({ counts, currentHour, avg }: { counts: number[]; currentHour: number; avg: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  // Most gyms open around 5 am. Show the night too when somebody came then, so the bars add up to the total.
  const from = Math.min(5, ...counts.map((n, h) => (n > 0 || avg[h] > 0 || h === currentHour ? h : 5)));
  const hours = counts.map((_, h) => h).filter((h) => h >= from);
  const max = Math.ceil(Math.max(4, ...hours.map((h) => Math.max(counts[h], avg[h]))) / 2) * 2;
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
            Today {hover > currentHour ? "—" : counts[hover]} · usual {avg[hover] > 0 && avg[hover] < 1 ? "under 1" : avg[hover].toFixed(0)}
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
