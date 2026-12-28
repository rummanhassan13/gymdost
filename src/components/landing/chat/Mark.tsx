import { BOWL, BOWL_WIDTH, DOT } from "../../logo-shapes";

/** The Nafaro mark for the chat. The arms take the text color. `moving`: the dot swings between them while an answer is on its way. */
export function Mark({ size, moving = false, className = "" }: { size: number; moving?: boolean; className?: string }) {
  return (
    <svg width={size} height={Math.round((size * 604.3) / 798.8)} viewBox="227.3 344.9 798.8 604.3" className={`shrink-0 overflow-visible ${className}`} aria-hidden>
      <path d={BOWL} fill="none" stroke="currentColor" strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
      <circle cx={DOT.x} cy={DOT.y} r={DOT.r} fill="#f2a900" className={moving ? "chat-dot chat-dot-moving" : "chat-dot"} />
    </svg>
  );
}
