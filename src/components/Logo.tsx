export function LogoMark({ size = 28 }: { size?: number }) {
  // A weight plate seen face-on, with a tick cut through the hub.
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="15" fill="#f2a900" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="#18252b" strokeOpacity=".18" strokeWidth="1.5" />
      <path d="M10.5 16.4l3.6 3.6 7.4-8" fill="none" stroke="#18252b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark />
      <span className={`font-display text-[19px] font-bold tracking-[-0.02em] ${light ? "text-white" : "text-ink"}`} style={{ fontFamily: "var(--font-display)" }}>
        GymDost
      </span>
    </span>
  );
}
