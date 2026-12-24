"use client";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, Empty, Panel } from "@/components/ui";
import { useApi } from "@/lib/api";
import { displayPhone, fmtLongDate, fmtTime, pkr } from "@/lib/format";
import type { ReceiptView } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/types";

/** One receipt, ready to print on any paper: the menu and buttons are left off the page. */
export default function ReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<ReceiptView>(`/api/payments/${id}`);
  if (error && !data) return <Panel><Empty title="This receipt couldn't be opened" body={error.message} action={error.status === 404 ? <Link href="/app/payments" className="underline">All payments</Link> : <Button onClick={() => reload()}>Try again</Button>} /></Panel>;
  if (!data) return <p className="py-12 text-center text-sm text-ink-3">Loading…</p>;
  const { payment: p, gym } = data;
  const line = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-6 border-b border-line py-2.5"><dt className="text-ink-3">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;
  return (
    <>
      <style>{`@media print { body * { visibility: hidden } #receipt, #receipt * { visibility: visible } #receipt { position: absolute; inset: 0 auto auto 0; width: 100%; max-width: 420px; border: 0; background: #fff } @page { margin: 10mm } }`}</style>
      <div className="mb-4 flex items-center justify-between">
        <Link href="/app/payments" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={16} /> All payments</Link>
        <Button variant="dark" onClick={() => window.print()}><Printer size={16} /> Print</Button>
      </div>
      <div id="receipt" className="mx-auto max-w-[460px] rounded-[var(--radius-card)] border border-line bg-paper p-6 text-sm">
        <div className="text-center">
          <h1 className="text-xl font-extrabold tracking-[-0.028em]">{gym.name}</h1>
          <p className="text-ink-3">{[gym.area, gym.city].filter(Boolean).join(", ")}</p>
          {gym.phone && <p className="text-ink-3">{displayPhone(gym.phone)}</p>}
        </div>
        {p.status === "reversed" && <p className="mt-4 rounded-[10px] border border-overdue/40 px-3 py-2 text-center font-semibold text-overdue">Reversed on {fmtLongDate(p.reversedAt!)}. This receipt is not valid.</p>}
        <p className="mt-5 text-center text-ink-3">Receipt {p.receiptNo}</p>
        <p className={`text-center text-[34px] font-semibold leading-tight ${p.status === "reversed" ? "text-ink-3 line-through" : ""}`}>{pkr(p.amount)}</p>
        <dl className="mt-4">
          {line("Member", `${p.memberName} (${p.memberCode})`)}
          {line("Plan", `${p.planName} · ${pkr(p.price)}`)}
          {line("Paid on", `${fmtLongDate(p.paidAt)}, ${fmtTime(p.paidAt)}`)}
          {line("Paid by", METHOD_LABEL[p.method])}
          {p.ref && line("Transaction ID", <span className="break-all">{p.ref}</span>)}
          {p.cycles > 0 ? line("Covers", `${fmtLongDate(p.periodFrom)} to ${fmtLongDate(p.periodTo)}`) : line("Part payment", `${pkr(p.price - p.creditAfter)} still to pay`)}
          {p.discount > 0 && line("Let off", pkr(p.discount))}
          {p.cycles > 0 && p.creditAfter > 0 && line("Kept as credit", pkr(p.creditAfter))}
          {line("Received by", p.recordedName)}
        </dl>
        <p className="mt-5 text-center text-xs text-ink-3">Thank you.</p>
      </div>
    </>
  );
}
