"use client";
import { useEffect, useState } from "react";
import { BOWL, BOWL_WIDTH, DOT } from "../logo-shapes";

/** The round ends reach past the path: this much of it, when the path is 100 long (it measures 1,136). */
const ENDS = (BOWL_WIDTH / 1136) * 100;
let shown = false;

/** The bowl of the logo as a gauge, for dark backgrounds: filled from the left, up to `share` (0 to 1). It fills in front of you once each time the app is opened. */
export function BowlGauge({ share, className }: { share: number; className?: string }) {
  const [play] = useState(() => !shown);
  useEffect(() => { shown = true; }, []);
  // The front edge of the yellow stands at the right place, round end included. Very little shows as one dot at the start.
  const long = Math.max(0.01, Math.min(1, share) * (100 + ENDS) - ENDS);
  const line = { d: BOWL, fill: "none", strokeWidth: BOWL_WIDTH, strokeLinecap: "round" as const, pathLength: 100 };
  return (
    <svg viewBox="227.3 344.9 798.8 604.3" className={className} overflow="visible" aria-hidden>
      <path {...line} stroke="var(--color-iron-3)" />
      {share > 0 && <path {...line} stroke="var(--color-marigold)" className={play ? "bowl bowl-fill" : "bowl"} style={{ strokeDasharray: `${long} 300`, ["--full" as string]: long }} />}
      <circle cx={DOT.x} cy={DOT.y} r={DOT.r} fill="var(--color-marigold)" className={play ? "bowl-dot" : undefined} />
    </svg>
  );
}
