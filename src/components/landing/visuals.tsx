import { BadgeCheck, Check, ScanText } from "lucide-react";

/* Small pieces of the app, drawn as real text so they stay sharp and load at once. Every name and number is made up. */

/** A payment receipt with the values read from it */
export function ReceiptPiece({ compact = false }: { compact?: boolean }) {
  const rows: [string, string][] = [["Amount", "PKR 5,000"], ["Paid on", "12 Dec, 10:14 AM"], ["Transaction ID", "RST48213077"]];
  return (
    <div className={`rounded-card bg-paper text-ink shadow-[0_24px_60px_-24px_rgba(15,24,28,.55)] ${compact ? "p-4" : "p-6"}`}>
      <p className={`flex items-center gap-2 font-semibold ${compact ? "text-[13px]" : "text-[16px]"}`}><ScanText size={compact ? 16 : 20} aria-hidden /> AI read this receipt</p>
      <dl className={`mt-3 divide-y divide-line ${compact ? "text-[13px]" : "text-[16px]"}`}>
        {rows.map(([k, v]) => <div key={k} className={compact ? "py-1.5" : "flex justify-between gap-4 py-3"}><dt className="text-ink-2">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
      </dl>
      <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full bg-paid-soft font-medium text-paid ${compact ? "px-2.5 py-1 text-[13px]" : "px-3 py-1.5 text-[15px]"}`}><BadgeCheck size={compact ? 14 : 16} aria-hidden /> Not used before</p>
      {!compact && <p className="mt-5 flex h-12 items-center justify-center gap-2 rounded-[10px] bg-iron text-[16px] font-semibold text-white"><Check size={18} aria-hidden /> Confirm PKR 5,000</p>}
    </div>
  );
}
