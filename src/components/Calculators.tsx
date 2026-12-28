"use client";

import { useState } from "react";
import { num, pkr } from "@/lib/format";
import { monthlyBill, PLAN_LABEL, priceFor, PRICING } from "@/lib/pricing";

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; fmt: (n: number) => string }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-sm">
        <span className="text-ink-2">{label}</span>
        <span className="font-semibold">{fmt(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full accent-[#18252b]" />
    </label>
  );
}

/** What late and missed renewals cost a gym each month. */
export function LeakCalculator() {
  const [members, setMembers] = useState(200);
  const [fee, setFee] = useState(5000);
  const [late, setLate] = useState(10);
  const billed = members * fee;
  const leak = Math.round((billed * late) / 100);
  const price = priceFor(members);
  return (
    <div className="grid gap-8 rounded-panel border border-line bg-paper p-6 md:grid-cols-[1fr_1fr] md:p-8">
      <div className="space-y-6">
        <Slider label="Active members" value={members} min={40} max={600} step={10} onChange={setMembers} fmt={(n) => num(n)} />
        <Slider label="Monthly fee" value={fee} min={2000} max={12000} step={500} onChange={setFee} fmt={(n) => `PKR ${num(n)}`} />
        <Slider label="Renewals paid late or not at all" value={late} min={2} max={30} step={1} onChange={setLate} fmt={(n) => `${n}%`} />
        <p className="text-[13px] text-ink-3">Set the last slider to what you see at your gym. The 10% it starts at is only an example, not a measured figure.</p>
      </div>
      <div className="flex flex-col justify-center rounded-[16px] bg-iron p-6 text-white">
        <p className="text-sm text-white/70">Fees slipping through each month</p>
        <p className="mt-1 whitespace-nowrap font-display text-[34px] font-semibold leading-none xl:text-[40px]" style={{ fontFamily: "var(--font-display)" }}>
          PKR {num(leak)}
        </p>
        <p className="mt-3 text-sm text-white/70">out of PKR {num(billed)} you bill.</p>
        <div className="mt-6 border-t border-white/15 pt-4 text-sm">
          <p>
            Nafaro for {num(members)} members: <span className="font-semibold">PKR {num(price)} a month</span>
          </p>
          <p className="mt-1 text-white/70">It pays for itself if it recovers {Math.max(1, Math.ceil(price / fee))} late {Math.ceil(price / fee) === 1 ? "fee" : "fees"} a month.</p>
        </div>
      </div>
    </div>
  );
}

export function PriceCalculator() {
  const [members, setMembers] = useState(220);
  const [door, setDoor] = useState(false);
  const { plan, amount, doorFee } = monthlyBill(members, door);
  return (
    <div className="rounded-panel border border-line bg-paper p-6">
      <Slider label="Active members" value={members} min={20} max={PRICING.large.maxMembers} step={10} onChange={setMembers} fmt={(n) => num(n)} />
      <label className="mt-5 flex items-center gap-2.5 text-sm text-ink-2">
        <input type="checkbox" checked={door} onChange={(e) => setDoor(e.target.checked)} className="size-4 accent-[#18252b]" /> With a fingerprint door
      </label>
      <p className="mt-6 text-sm text-ink-2">Your monthly price</p>
      <p className="font-display text-[40px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
        PKR {num(amount)}
      </p>
      <p className="mt-2 text-sm text-ink-3">
        {PLAN_LABEL[plan]}: one flat price up to {num(PRICING[plan].maxMembers)} active members{doorFee ? `, with ${pkr(doorFee)} for the fingerprint door` : door ? ", with the fingerprint door" : ""}. Frozen and lapsed members don&apos;t count.
      </p>
    </div>
  );
}
