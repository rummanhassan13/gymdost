"use client";

import { Ban, CheckCheck, DoorOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { cx } from "./ui";

const STEPS = [0, 900, 2600, 3900, 5200]; // ms at which each step appears
const LOOP = 9800;

function useStep() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setStep(4);
      return;
    }
    let timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      timers = STEPS.map((t, i) => setTimeout(() => setStep(i), t));
      timers.push(setTimeout(run, LOOP));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);
  return step;
}

export function FeeLoop() {
  const step = useStep();
  const paid = step >= 4;
  return (
    <div className="relative mx-auto grid w-full max-w-[560px] items-end gap-4 sm:grid-cols-[300px_1fr]">
      {/* Phone */}
      <div className="rounded-[34px] bg-iron p-2.5 shadow-[0_30px_60px_-30px_rgba(24,37,43,.6)]">
        <div className="overflow-hidden rounded-[26px] bg-[#efeae2]">
          <div className="flex items-center gap-2.5 bg-[#1f4d3a] px-4 pb-3 pt-4 text-white">
            <span className="flex size-8 items-center justify-center rounded-full bg-marigold text-[12px] font-bold text-iron">IR</span>
            <div className="leading-tight">
              <p className="text-[13px] font-semibold">Iron Republic Fitness</p>
              <p className="text-[11px] text-white/70">{"business account"}</p>
            </div>
          </div>
          <div className="flex h-[380px] flex-col justify-end gap-2 p-3 text-[12.5px] leading-snug" aria-live="polite">
            {step >= 1 && (
              <div className="anim-rise max-w-[86%] self-start rounded-2xl rounded-bl-md bg-white px-3 py-2 text-ink shadow-[0_1px_0_rgba(0,0,0,.06)]">
                Assalam o Alaikum Ali! Iron Republic ki membership aaj renew hogi. Fees: PKR 5,000. Raast par payment kar ke screenshot is link par upload kar dein.
                <span className="mt-0.5 block text-right text-[10px] text-ink-3">10:00 am</span>
              </div>
            )}
            {step >= 2 && (
              <div className="anim-rise w-[62%] self-end rounded-2xl rounded-br-md bg-[#d9fdd3] p-1.5 shadow-[0_1px_0_rgba(0,0,0,.06)]">
                <div className="receipt-paper rounded-xl border border-line p-2.5">
                  <p className="text-[10px] text-ink-3">Uploaded from the link · Raast transfer</p>
                  <p className="font-display text-[19px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
                    Rs. 5,000
                  </p>
                  <p className="text-[10px] text-paid">Transfer successful</p>
                  <p className="mt-1 text-[10px] text-ink-3">Txn RST48213077</p>
                </div>
                <span className="flex items-center justify-end gap-1 px-1 pt-0.5 text-[10px] text-ink-3">
                  10:14 am <CheckCheck size={12} className="text-[#2f8fd8]" />
                </span>
              </div>
            )}
            {step === 3 && (
              <div className="anim-rise self-start rounded-2xl rounded-bl-md bg-white px-3 py-2.5 shadow-[0_1px_0_rgba(0,0,0,.06)]" aria-label="Typing">
                <span className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-1.5 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${i * 120}ms` }} />
                  ))}
                </span>
              </div>
            )}
            {step >= 4 && (
              <div className="anim-rise max-w-[86%] self-start rounded-2xl rounded-bl-md bg-white px-3 py-2 text-ink shadow-[0_1px_0_rgba(0,0,0,.06)]">
                Shukriya Ali! PKR 5,000 mil gaye. Iron Republic membership 12 Jan tak paid hai.
                <span className="mt-0.5 block text-right text-[10px] text-ink-3">10:15 am</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* What the gym sees */}
      <div className="space-y-3 pb-2">
        <p className="text-xs text-ink-3">An example, with made-up names and numbers.</p>
        <div className="rounded-[16px] border border-line bg-paper p-4">
          <p className="text-xs text-ink-3">Ali Raza · device ID 1043</p>
          <p className={cx("mt-1 font-display text-[19px] font-semibold leading-tight transition-colors", paid ? "text-paid" : "text-ink")} style={{ fontFamily: "var(--font-display)" }}>
            {paid ? "Paid until 12 Jan" : "Fee due today"}
          </p>
          <p className={cx("mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors", paid ? "bg-paid-soft text-paid" : "bg-overdue-soft text-overdue")}>
            {paid ? <DoorOpen size={13} /> : <Ban size={13} />}
            {paid ? "Fingerprint door: open" : "Fingerprint door: paused"}
          </p>
        </div>
        <div className="rounded-[16px] bg-iron p-4 text-white">
          <p className="text-xs text-white/60">Collected this month</p>
          <p className="mt-1 font-display text-[26px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
            PKR {paid ? "817,500" : "812,500"}
          </p>
          <p className="mt-2 text-xs text-white/60">{paid ? "Confirmed at reception, one tap" : step >= 2 ? "Screenshot waiting in the inbox" : "Waiting for payment"}</p>
        </div>
      </div>
    </div>
  );
}
