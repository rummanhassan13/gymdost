"use client";
import { ArrowLeft, Printer, Share } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppHeader, Nothing, Waiting } from "@/components/phone/kit";
import { usePhone } from "@/components/phone/use-phone";
import { Button, Empty, Panel } from "@/components/ui";
import { useApi } from "@/lib/api";
import { displayPhone, fmtLongDate, fmtTime, pkr } from "@/lib/format";
import type { ReceiptView } from "@/lib/money";
import { toast } from "@/lib/toast";
import { METHOD_LABEL } from "@/lib/types";

/** What the receipt says, line by line: on the paper, and in the words that are shared. */
const linesOf = ({ payment: p }: ReceiptView): [string, string][] => [
  ["Member", `${p.memberName} (${p.memberCode})`],
  ["Plan", `${p.planName} · ${pkr(p.price)}`],
  ["Paid on", `${fmtLongDate(p.paidAt)}, ${fmtTime(p.paidAt)}`],
  ["Paid by", METHOD_LABEL[p.method]],
  ...(p.ref ? [["Transaction ID", p.ref] as [string, string]] : []),
  p.cycles > 0 ? ["Covers", `${fmtLongDate(p.periodFrom)} to ${fmtLongDate(p.periodTo)}`] : ["Part payment", `${pkr(p.price - p.creditAfter)} still to pay`],
  ...(p.discount > 0 ? [["Let off", pkr(p.discount)] as [string, string]] : []),
  ...(p.cycles > 0 && p.creditAfter > 0 ? [["Kept as credit", pkr(p.creditAfter)] as [string, string]] : []),
  ["Received by", p.recordedName],
];
const reversedLine = (v: ReceiptView) => (v.payment.status === "reversed" ? `Reversed on ${fmtLongDate(v.payment.reversedAt!)}. This receipt is not valid.` : null);

/** Hands the receipt to the phone's own share sheet; where there is none, copies its words. */
async function share(v: ReceiptView) {
  const title = `${v.gym.name}, receipt ${v.payment.receiptNo}`;
  const text = [title, reversedLine(v), pkr(v.payment.amount), "", ...linesOf(v).map(([k, x]) => `${k}: ${x}`), "", "Thank you."].filter((x) => x !== null).join("\n");
  if (typeof navigator.share === "function") {
    try { return await navigator.share({ title, text }); } catch (e) { if ((e as Error).name === "AbortError") return; /* closed without choosing */ }
  }
  try { await navigator.clipboard.writeText(text); toast({ tone: "ok", title: "Receipt copied", body: "Paste it into a message." }); } catch { toast({ tone: "warn", title: "This phone can't share it. Print it instead." }); }
}

/** One receipt, ready to print on any paper: the menu and buttons are left off the page. */
export default function ReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const phone = usePhone();
  const { data, error, reload } = useApi<ReceiptView>(`/api/payments/${id}`);
  if (error && !data) {
    const say = { title: "This receipt couldn't be opened", body: error.message, action: error.status === 404 ? <Link href="/app/payments" className="underline app:flex app:h-12 app:items-center app:px-4 app:text-[16px]">All payments</Link> : <Button onClick={() => reload()}>Try again</Button> };
    return phone ? <><AppHeader title="Receipt" /><Nothing {...say} /></> : <Panel><Empty {...say} /></Panel>;
  }
  if (!data) return phone ? <><AppHeader title="Receipt" /><Waiting /></> : <p className="py-12 text-center text-sm text-ink-3">Loading…</p>;
  const { payment: p, gym } = data, reversed = reversedLine(data);
  return (
    <>
      <style>{`@media print { body * { visibility: hidden } #receipt, #receipt * { visibility: visible } #receipt { position: absolute; inset: 0 auto auto 0; width: 100%; max-width: 420px; border: 0; background: #fff } @page { margin: 10mm } }`}</style>
      {phone ? <AppHeader title={`Receipt ${p.receiptNo}`} sub={p.memberName} /> : (
        <div className="mb-4 flex items-center justify-between">
          <Link href="/app/payments" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={16} /> All payments</Link>
          <Button variant="dark" onClick={() => window.print()}><Printer size={16} /> Print</Button>
        </div>
      )}
      <div id="receipt" className="mx-auto max-w-[460px] rounded-[var(--radius-card)] border border-line bg-paper p-6 text-sm app:rounded-[18px] app:border-transparent app:px-5 app:text-[15px]">
        <div className="text-center">
          {phone ? <h2 className="break-words text-xl font-extrabold tracking-[-0.028em]">{gym.name}</h2> : <h1 className="text-xl font-extrabold tracking-[-0.028em]">{gym.name}</h1>}
          <p className="text-ink-3">{[gym.area, gym.city].filter(Boolean).join(", ")}</p>
          {gym.phone && <p className="text-ink-3">{displayPhone(gym.phone)}</p>}
        </div>
        {reversed && <p className="mt-4 rounded-[10px] border border-overdue/40 px-3 py-2 text-center font-semibold text-overdue">{reversed}</p>}
        <p className="mt-5 text-center text-ink-3">Receipt {p.receiptNo}</p>
        <p className={`text-center text-[34px] font-semibold leading-tight app:font-display app:text-[38px] app:font-extrabold app:tracking-[-0.03em] ${reversed ? "text-ink-3 line-through" : ""}`}>{pkr(p.amount)}</p>
        <dl className="mt-4">
          {linesOf(data).map(([k, v]) => <div key={k} className="flex justify-between gap-6 border-b border-line py-2.5"><dt className="text-ink-3 app:shrink-0">{k}</dt><dd className="text-right font-medium app:min-w-0 app:break-words">{k === "Transaction ID" ? <span className="break-all">{v}</span> : v}</dd></div>)}
        </dl>
        <p className="mt-5 text-center text-xs text-ink-3">Thank you.</p>
      </div>
      {phone && (
        <div className="sticky z-10 -mx-4 mt-2 bg-chalk px-4 py-3" style={{ bottom: "calc(62px + env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-[460px] gap-2.5">
            <Button size="lg" className="shrink-0" onClick={() => window.print()}><Printer size={20} aria-hidden /> Print</Button>
            <Button variant="primary" size="lg" className="flex-1" onClick={() => void share(data)}><Share size={20} aria-hidden /> Share</Button>
          </div>
        </div>
      )}
    </>
  );
}
