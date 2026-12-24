import { BadgeCheck, Check, DoorOpen, Lock, ScanText } from "lucide-react";
import type { ReactNode } from "react";

/* Small pieces of the app, drawn as real text so they stay sharp and load at once. Every name and number is made up. */

const PILL = { paid: "bg-paid-soft text-paid", due: "bg-due-soft text-due", overdue: "bg-overdue-soft text-overdue", frozen: "bg-frozen-soft text-frozen" };
function Pill({ kind, children }: { kind: keyof typeof PILL; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium ${PILL[kind]}`}>{children}</span>;
}
const Row = ({ children }: { children: ReactNode }) => <li className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5">{children}</li>;
const List = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-line rounded-card border border-line bg-paper text-[15px]">{children}</ul>;

export const MembersPiece = () => (
  <List>
    <Row><span className="font-medium">Ayesha Shah</span><Pill kind="paid">Paid to 14 Jan</Pill></Row>
    <Row><span className="font-medium">Bilal Hussain</span><Pill kind="due">Due tomorrow</Pill></Row>
    <Row><span className="font-medium">Faisal Javed</span><Pill kind="overdue">6 days late</Pill></Row>
    <Row><span className="font-medium">Sana Iqbal</span><Pill kind="frozen">Frozen</Pill></Row>
  </List>
);

export const FeesPiece = () => (
  <div className="rounded-card border border-line bg-paper p-5">
    <p className="text-[15px] text-ink-2">Fees collected in December</p>
    <p className="mt-1 font-display text-[34px] font-semibold leading-none tracking-[-0.02em]">PKR 417,500</p>
    <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-chalk"><div className="h-full w-[62%] rounded-full bg-paid" /></div>
    <p className="mt-3 text-[15px] text-ink-2"><span className="font-semibold text-ink">PKR 251,500</span> still to collect from 46 members</p>
  </div>
);

export const StaffPiece = () => (
  <List>
    <Row><span><span className="block font-medium">Usman</span><span className="text-[13px] text-ink-3">Front desk, morning</span></span><span className="font-semibold">PKR 9,500</span></Row>
    <Row><span><span className="block font-medium">Nadia</span><span className="text-[13px] text-ink-3">Front desk, evening</span></span><span className="font-semibold">PKR 3,500</span></Row>
    <Row><span className="text-ink-2">Cash in hand today</span><span className="font-semibold">PKR 13,000</span></Row>
  </List>
);

export const DoorPiece = () => (
  <List>
    <Row><span className="font-medium">Hamza Tariq</span><Pill kind="paid"><DoorOpen size={14} aria-hidden /> Let in, 6:42 PM</Pill></Row>
    <Row><span className="font-medium">Saad Malik</span><Pill kind="overdue"><Lock size={14} aria-hidden /> Fee overdue</Pill></Row>
    <Row><span className="font-medium">Zara Ahmed</span><Pill kind="paid"><DoorOpen size={14} aria-hidden /> Let in, 6:55 PM</Pill></Row>
  </List>
);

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
