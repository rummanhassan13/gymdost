import { BOWL, BOWL_WIDTH } from "@/components/logo-shapes";
import { Doodle } from "./motion/pieces";

/* What a gym carries, as plates on one bar. In loading order: from the inside out, left and right in turn. */
const PLATES = [
  { side: "l", size: "a", name: "Members", line: "136 names, plans and due dates. In your head, or in a register.", look: "bg-iron text-white" },
  { side: "r", size: "a", name: "Fees", line: "Who paid, who didn't, and who says they did.", look: "bg-iron text-white" },
  { side: "l", size: "b", name: "Staff", line: "Who took the cash, and does the drawer add up tonight?", look: "bg-marigold text-iron" },
  { side: "r", size: "b", name: "Receipts", line: "Dozens of screenshots on WhatsApp. One of them was used before.", look: "bg-marigold text-iron" },
  { side: "l", size: "c", name: "Door", line: "Somebody 20 days late just walked in.", look: "bg-iron-3 text-white" },
  { side: "r", size: "c", name: "Messages", line: "The same reminder, typed again, every single day.", look: "bg-iron-3 text-white" },
] as const;
const INSIDE = { a: "var(--half)", b: "(var(--half) + var(--a) + 3px)", c: "(var(--half) + var(--a) + var(--b) + 6px)" };

/** The barbell: every plate is a job, and at the end the arms of the logo lift all of it. engine.ts moves it. Still, it shows the end. */
export function Barbell() {
  return (
    <section data-bar="" aria-label="What Nafaro takes off you" className="bar relative rounded-panel bg-paper">
      <div className="bar-pin flex flex-col items-center justify-center overflow-hidden rounded-panel px-5 py-16 text-center md:py-10">
        <Doodle name="kettlebell" className="-left-6 bottom-[8%] w-[110px] text-line-strong md:left-[5%] md:w-[170px]" drift="0.1 10" />
        <Doodle name="rope" className="-right-8 top-[14%] w-[130px] text-line-strong md:right-[2%] md:top-[44%] md:w-[190px]" drift="0.1 -10" />
        <div className="bar-words relative grid w-full text-balance text-[34px] font-extrabold leading-[1] tracking-[-0.03em] md:text-[58px]">
          <h2>The heaviest thing in a gym is running it.</h2>
          <p className="font-display">Nafaro does the heavy lifting.</p>
        </div>
        <div aria-hidden className="bar-stage relative mt-8 w-full md:mt-10">
          <div data-bar-moving="" className="absolute inset-0">
            <span className="bar-shaft absolute rounded-full bg-edge" />
            {PLATES.map((p, n) => (
              <span key={p.name} data-n={n} data-side={p.side} className={`bar-plate absolute flex items-center justify-center rounded-[10px] font-display text-[15px] font-semibold tracking-[-0.01em] md:rounded-[14px] md:text-[25px] ${p.look}`}
                style={{ [p.side === "l" ? "right" : "left"]: `calc(50% + ${INSIDE[p.size]})`, width: `var(--${p.size})`, height: `var(--h${p.size})`, transform: "translateY(-50%)" }}>
                <span className={p.side === "l" ? "rotate-180" : ""}>{p.name}</span>
              </span>
            ))}
          </div>
          <svg data-bar-arms="" viewBox="227.3 422 798.8 527" className="absolute left-1/2 overflow-visible" style={{ top: "calc(50% + var(--t) / 2)", width: "var(--mark)", height: "calc(var(--mark) * .66)", transform: "translateX(-50%)" }}>
            <path d={BOWL} fill="none" stroke="#18252b" strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
          </svg>
          <span data-bar-head="" className="absolute left-1/2 top-1/2 rounded-full bg-marigold" style={{ width: "calc(var(--mark) * .292)", height: "calc(var(--mark) * .292)", transform: "translate(-50%, -50%) translateY(calc(var(--t) / 2 + var(--mark) * .0495))" }} />
        </div>
        <ul className="bar-lines relative mt-8 w-full max-w-[560px] text-[17px] leading-snug text-ink-2 md:mt-10 md:text-[20px]">
          {PLATES.map((p) => <li key={p.name}><strong className="font-semibold text-ink">{p.name}.</strong> {p.line}</li>)}
          <li><strong className="font-semibold text-ink">All of it, on one screen.</strong> Keep going, we&apos;ll show you.</li>
        </ul>
      </div>
    </section>
  );
}
