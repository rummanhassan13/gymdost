"use client";
import { useId, useRef, useState } from "react";
import door from "./img/tour-door.webp";
import doorPhone from "./img/tour-door-phone.webp";
import inbox from "./img/tour-inbox.webp";
import inboxPhone from "./img/tour-inbox-phone.webp";
import members from "./img/tour-members.webp";
import membersPhone from "./img/tour-members-phone.webp";
import payments from "./img/tour-payments.webp";
import paymentsPhone from "./img/tour-payments-phone.webp";
import renewals from "./img/tour-renewals.webp";
import renewalsPhone from "./img/tour-renewals-phone.webp";
import today from "./img/tour-today.webp";
import todayPhone from "./img/tour-today-phone.webp";

const SCREENS = [
  { name: "Today", line: "What came in, who is due and who was turned away. The whole gym before your first cup of tea.", wide: today, phone: todayPhone },
  { name: "Receipts", line: "AI reads every payment screenshot. This one was used before, so it can't be confirmed again.", wide: inbox, phone: inboxPhone },
  { name: "Members", line: "Plans, due dates, visits and history. See who has stopped coming before they leave.", wide: members, phone: membersPhone },
  { name: "Renewals", line: "Late, due today and due this week, with each message already written.", wide: renewals, phone: renewalsPhone },
  { name: "Payments", line: "Every rupee, and the name of whoever took it. Nothing can be deleted, only reversed with a reason.", wide: payments, phone: paymentsPhone },
  { name: "Door", line: "Every scan in one list. Past the grace period, the door stays shut until the fee is confirmed.", wide: door, phone: doorPhone },
];

/** Real screens of the dashboard, one at a time */
export function Tour() {
  const [at, setAt] = useState(0), id = useId(), tabs = useRef<HTMLDivElement>(null), s = SCREENS[at];
  const go = (n: number) => {
    const next = (n + SCREENS.length) % SCREENS.length, tab = tabs.current?.children[next] as HTMLElement | undefined;
    setAt(next); tab?.focus({ preventScroll: true });
    // Only the row of names moves, never the page
    if (tab && tabs.current) tabs.current.scrollTo({ left: tab.offsetLeft - 20, behavior: document.documentElement.hasAttribute("data-motion") ? "smooth" : "auto" });
  };
  return (
    <div>
      <div ref={tabs} role="tablist" aria-label="Screens of the dashboard" className="relative -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
        onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(at + d); } }}>
        {SCREENS.map((t, i) => (
          <button key={t.name} id={`${id}t${i}`} role="tab" type="button" aria-selected={i === at} aria-controls={`${id}p`} tabIndex={i === at ? 0 : -1} onClick={() => go(i)}
            className={`h-11 shrink-0 rounded-[10px] px-4 text-[16px] font-medium transition-colors duration-200 ${i === at ? "bg-marigold text-iron" : "bg-iron-2 text-[#c9d3d4] hover:bg-iron-3 hover:text-white"}`}>
            {t.name}
          </button>
        ))}
      </div>
      <div id={`${id}p`} role="tabpanel" aria-labelledby={`${id}t${at}`}>
        <p className="mt-5 min-h-[4.2em] max-w-[62ch] text-[17px] leading-relaxed text-[#c9d3d4] sm:min-h-[1.7em]">{s.line}</p>
        <picture key={s.name} className="mo-screen mt-5 block">
          <source media="(min-width: 640px)" srcSet={s.wide.src} width={s.wide.width} height={s.wide.height} />
          <img src={s.phone.src} width={s.phone.width} height={s.phone.height} loading="lazy" alt={`The ${s.name} screen of a demo gym`} className="mx-auto h-auto w-full max-w-[340px] rounded-panel sm:max-w-none" />
        </picture>
      </div>
      <p className="mt-4 text-[13px] text-[#9dabaf]">Real screens of a demo gym. The names and numbers are made up.</p>
    </div>
  );
}
