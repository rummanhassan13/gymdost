"use client";
import { Banknote, CreditCard, Landmark, QrCode, Smartphone, type LucideIcon } from "lucide-react";
import { useId } from "react";
import { cx } from "@/components/ui";
import { METHOD_LABEL, type PayMethod } from "@/lib/types";

export const METHOD_ICON: Record<PayMethod, LucideIcon> = { cash: Banknote, raast: QrCode, wallet: Smartphone, bank: Landmark, card: CreditCard };

/** How it was paid, as large choices. Real radio buttons underneath, so a keyboard and a screen reader know what they are. */
export function MethodPick<T extends PayMethod>({ value, onChange, options, label = "Paid by" }: { value: T | ""; onChange: (v: T) => void; options: readonly T[]; label?: string }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-6 gap-2">
        {options.map((k, i) => {
          const Icon: LucideIcon = METHOD_ICON[k], on = value === k;
          return (
            <label key={k} className={cx("relative flex min-h-[72px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[14px] px-1 py-2 text-center text-[14px] font-medium leading-tight transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
              options.length === 5 && i > 2 ? "col-span-3" : "col-span-2", on ? "bg-iron text-white" : "bg-chalk text-ink active:bg-line")}>
              <input type="radio" name={name} value={k} checked={on} onChange={() => onChange(k)} className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0" />
              <Icon size={22} strokeWidth={1.9} aria-hidden className={on ? "text-marigold" : "text-ink-2"} />
              {METHOD_LABEL[k]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
