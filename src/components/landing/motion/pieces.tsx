import type { CSSProperties } from "react";
import { DOODLES, type DoodleName } from "./doodles";

const nth = (i: number) => ({ "--i": i }) as CSSProperties;

/** The full stop that the yellow dot becomes when it lands */
export const Stop = () => <><span aria-hidden data-dot="" className="mo-stop" /><span className="sr-only">.</span></>;

/** A section's headline. Its words come up one by one, and the dot lands as the full stop. Leave the full stop out of the text. */
export function Title({ children, className = "", stop = true }: { children: string; className?: string; stop?: boolean }) {
  const words = children.split(" ");
  return (
    <h2 data-rise="" className={`text-balance text-[34px] font-extrabold leading-[1] tracking-[-0.03em] md:text-[54px] ${className}`}>
      {words.map((w, i) => (
        <span key={i}>
          {i > 0 && " "}
          {i === words.length - 1 && stop
            ? <span className="whitespace-nowrap"><span className="mo-w" style={nth(i)}><span>{w}</span></span><Stop /></span>
            : <span className="mo-w" style={nth(i)}><span>{w}</span></span>}
        </span>
      ))}
    </h2>
  );
}

/** A drawing in the background, in the text color of its parent. Decoration only. */
export function Doodle({ name, className, drift = "0.18 14" }: { name: DoodleName; className: string; drift?: string }) {
  const d = DOODLES[name];
  return (
    <div aria-hidden data-drift={drift} data-draw="" className={`mo-doodle pointer-events-none absolute ${className}`}>
      <svg viewBox={d.box} className="block h-auto w-full overflow-visible" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        {d.strokes.map((p, i) => <path key={i} d={p} pathLength={1} style={nth(i)} />)}
      </svg>
    </div>
  );
}
