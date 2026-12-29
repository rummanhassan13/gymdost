"use client";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Logo } from "@/components/Logo";
import { AppHeader, Nothing, Waiting } from "@/components/phone/kit";
import { usePhone } from "@/components/phone/use-phone";
import { Button, Empty, Panel } from "@/components/ui";
import { useApi } from "@/lib/api";
import { INVOICE_LABEL, type Invoice } from "@/lib/billing-types";
import { COMPANY } from "@/lib/company";
import { addDays } from "@/lib/dates";
import { fmtLongDate, num, pkr } from "@/lib/format";
import { PLAN_LABEL } from "@/lib/pricing";

const METHOD: Record<string, string> = { bank: "Bank transfer", raast: "Raast", online: "Online" };

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { data: i, error } = useApi<Invoice & { gym: string; area: string; city: string }>(`/api/billing/invoices/${id}`);
  const phone = usePhone();
  if (phone && !i) return <><AppHeader title="Invoice" />{error ? <Nothing title="This invoice couldn't be opened" body={error.message} action={<Link href="/app/billing" className="flex min-h-11 items-center font-medium underline">Back to Billing</Link>} /> : <Waiting rows={5} />}</>;
  if (error) return <Panel><Empty title={error.message} action={<Link href="/app/billing" className="underline">Back to Billing</Link>} /></Panel>;
  if (!i) return <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p>;
  const rows: [string, string][] = [
    ["Plan", PLAN_LABEL[i.plan]], ["Month", `${fmtLongDate(i.periodStart)} to ${fmtLongDate(addDays(i.periodEnd, -1))}`], ["Active members on the day it was made", num(i.activeMembers)],
    ...(i.status === "paid" ? [["Paid on", fmtLongDate(i.paidAt!)], ["Paid by", METHOD[i.method ?? ""] ?? "—"], ["Transaction ID", i.ref ?? "—"]] as [string, string][] : [["Pay by", fmtLongDate(i.dueDate)]] as [string, string][]),
  ];
  return (
    <>
      <style>{`@media print { body * { visibility: hidden } #invoice, #invoice * { visibility: visible } #invoice { position: absolute; inset: 0; border: 0 } }`}</style>
      {phone ? <AppHeader title="Invoice" sub={i.number} /> : <div className="mx-auto mb-4 flex max-w-[720px] items-center justify-between">
        <Link href="/app/billing" className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={15} /> Billing</Link>
        <Button size="sm" onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</Button>
      </div>}
      <div id="invoice" className="mx-auto max-w-[720px] rounded-[var(--radius-card)] border border-line bg-paper p-6 max-sm:p-5 md:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><Logo /><p className="mt-2 text-sm text-ink-3">{[COMPANY.legalName, COMPANY.address, COMPANY.taxNumber, COMPANY.email].filter(Boolean).map((x) => <span key={x} className="block">{x}</span>)}</p></div>
          <div className="text-right max-sm:w-full max-sm:text-left"><p className="font-display text-[24px] font-extrabold tracking-[-0.028em]" role="heading" aria-level={phone ? 2 : 1}>Invoice</p><p className="text-sm text-ink-2">{i.number}<br />{fmtLongDate(i.issuedAt)}</p><p className="mt-1 text-sm font-semibold">{INVOICE_LABEL[i.status]}</p></div>
        </div>
        {i.testMoney && <p className="mt-6 rounded-[10px] bg-iron px-4 py-2 text-center text-sm font-semibold text-white">Test money. No real payment was made.</p>}
        <p className="mt-8 text-sm text-ink-3">For</p>
        <p className="font-medium">{i.gym}</p>
        <p className="text-sm text-ink-2">{[i.area, i.city].filter(Boolean).join(", ")}</p>
        <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
          {rows.map(([k, x]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-ink-3">{k}</dt><dd className="min-w-0 text-right [overflow-wrap:anywhere]">{x}</dd></div>)}
          <div className="flex justify-between gap-4 py-3 text-lg font-semibold"><dt>Total</dt><dd>{pkr(i.amount)}</dd></div>
        </dl>
        {i.note && <p className="mt-4 text-sm text-ink-2">{i.note}</p>}
      </div>
      {phone && <Button variant="dark" size="lg" className="mt-4 w-full" onClick={() => window.print()}><Printer size={20} aria-hidden /> Print or save as PDF</Button>}
    </>
  );
}
