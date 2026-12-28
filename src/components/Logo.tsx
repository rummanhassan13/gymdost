import { BOWL, BOWL_WIDTH, DOT, LETTER_O, LETTERS } from "./logo-shapes";

/**
 * The side by side Nafaro logo, everywhere.
 * Never narrower than 96 px. White letters on charcoal, charcoal letters on light.
 */
export function Logo({ width = 118, onDark = false, home = false }: { width?: number; onDark?: boolean; /** Where the opening animation puts its logo down */ home?: boolean }) {
  const ink = onDark ? "#ffffff" : "#18252b";
  return (
    <svg width={width} height={Math.round((width * 362.6) / 1759.1)} viewBox="0 0 1759.1 362.6" role="img" aria-label="Nafaro" data-intro-home={home ? "" : undefined}>
      <g transform="translate(-136.38 -206.94) scale(.6)">
        <path d={BOWL} fill="none" stroke={ink} strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
        <circle cx={DOT.x} cy={DOT.y} r={DOT.r} fill="#f2a900" />
      </g>
      <g transform="translate(405.78 -329.42)">
        <path d={LETTERS.join("")} fill={ink} />
        <path d={LETTER_O} fill="#f2a900" />
      </g>
    </svg>
  );
}

/** The mark alone, for narrow places. Never smaller than 24 px, and never right before the name. */
export function LogoMark({ size = 40, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <svg width={size} height={Math.round((size * 604.3) / 798.8)} viewBox="227.3 344.9 798.8 604.3" aria-hidden>
      <path d={BOWL} fill="none" stroke={onDark ? "#ffffff" : "#18252b"} strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
      <circle cx={DOT.x} cy={DOT.y} r={DOT.r} fill="#f2a900" />
    </svg>
  );
}

/** The arms of the logo, very big and cropped, in a tone close to the background. Decoration only. */
export function Arms({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="227 422 799 528" className={`pointer-events-none absolute ${className}`} aria-hidden>
      <path d={BOWL} fill="none" stroke="currentColor" strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
    </svg>
  );
}
