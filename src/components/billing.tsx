"use client";

import { useState } from "react";
import { act, api, useApi } from "@/lib/api";
import type { BillingView, Invoice } from "@/lib/billing-types";
import { INVOICE_LABEL } from "@/lib/billing-types";
import { addDays } from "@/lib/dates";
import { fmtDate, fmtLongDate, pkr } from "@/lib/format";
import { PLAN_LABEL, PRICING } from "@/lib/pricing";
import { CopyRow, FootSheet } from "./phone/form";
import { usePhone } from "./phone/use-phone";
import { useMe, useToday } from "./session";
import { Button, Field, inputCls, Modal } from "./ui";

/* What Billing knows and does, for the page on a computer and the screen on a phone. */

export const subTone = { trialing: "info", active: "ok", past_due: "warn", suspended: "bad", cancelled: "neutral" } as const;
export const invTone = { open: "warn", submitted: "info", paid: "ok", void: "neutral" } as const;
/** What an invoice's label says, and its colour. */
export const invoiceLabel = (i: Invoice, today: string) => {
  const late = i.status === "open" && i.dueDate < today;
  return { late, tone: late ? "bad" as const : invTone[i.status], text: i.status === "open" ? (late ? `Was due ${fmtDate(i.dueDate)}` : `Pay by ${fmtDate(i.dueDate)}`) : INVOICE_LABEL[i.status] };
};

/** Everything the Billing screens show and do. */
export function useBilling() {
  const owner = useMe().role === "owner", today = useToday();
  const { data: v, error, reload } = useApi<BillingView>("/api/billing");
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: { title: string; body?: string }) => { setBusy(true); const r = await act(fn, ok); setBusy(false); return r; };
  const restart = async () => {
    const r = await run(() => api.post<{ payFirst: boolean }>("/api/billing/restart"));
    if (r?.payFirst) setPaying(v!.invoices.find((i) => i.status === "open") ?? null);
  };
  const payOnline = async (i: Invoice) => { const r = await run(() => api.post<{ url: string }>(`/api/billing/invoices/${i.id}/pay`)); if (r) location.href = r.url; };
  return { v, error, reload, owner, today, paying, setPaying, cancel, setCancel, busy, restart, payOnline };
}
/** What makes the next invoice differ from the plain price of the plan, in words. */
export const estimateNotes = (v: BillingView) => ({
  door: v.estimate && v.estimate.doorFee > 0 ? `${pkr(v.estimate.doorFee)} of it is for the fingerprint door, because you have a machine switched on.` : null,
  moved: v.periodEnd && v.estimate && v.estimate.plan !== v.plan ? `At this size your next invoice will be on ${PLAN_LABEL[v.estimate.plan]}.` : null,
});

const NOT_SET = "Not set yet";

export function PayModal({ invoice, view, onClose }: { invoice: Invoice | null; view: BillingView; onClose: () => void }) {
  const [ref, setRef] = useState("");
  const [method, setMethod] = useState<"bank" | "raast">("raast");
  const [busy, setBusy] = useState(false);
  const phone = usePhone();
  if (!invoice) return null;
  const p = view.payTo;
  const rows = [["Account title", p.title], ["Raast ID", p.raast], ["Bank", p.bank], ["Account number", p.account], ["IBAN", p.iban]].filter(([, v]) => v || !p.configured);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await act(() => api.post(`/api/billing/invoices/${invoice.id}/submit`, { ref, method }), { title: "Thank you. We'll check it", body: "The invoice shows as paid once we've seen the money in our account." });
    setBusy(false);
    if (ok) onClose();
  };
  const title = `Pay ${pkr(invoice.amount)}`;
  const notReady = !p.configured && <p role="alert" className="rounded-[10px] bg-due-soft px-3 py-2.5 text-sm text-due app:rounded-[14px] app:px-4 app:py-3 app:text-[15px]">Nafaro&apos;s account details aren&apos;t set up yet. Don&apos;t send money until you see them here. Contact us and we&apos;ll sort it out.</p>;
  const fields = (
    <>
      <Field label="How you paid">
        <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as "bank" | "raast")}>
          <option value="raast">Raast</option>
          <option value="bank">Bank transfer</option>
        </select>
      </Field>
      <Field label="Transaction ID" hint="On the receipt in your bank app. Each ID can be used once."><input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="send" /></Field>
    </>
  );
  const disabled = busy || ref.trim().length < 5, word = busy ? "Sending…" : "I've paid";
  // On a phone the bank app is on the same phone, so every detail can be copied over
  if (phone) return (
    <FootSheet title={title} onClose={onClose} foot={<Button variant="primary" size="lg" className="w-full" type="submit" form="pay" disabled={disabled}>{word}</Button>}>
      <div className="space-y-4">
        {notReady}
        <p className="text-[16px] font-semibold leading-snug">1. Send {pkr(invoice.amount)} from your bank or wallet app</p>
        <div className="overflow-hidden rounded-[18px] bg-chalk [&>*+*]:border-t [&>*+*]:border-line">
          {rows.map(([k, x]) => x ? <CopyRow key={k} label={k} value={x} /> : <div key={k} className="px-4 py-2.5"><p className="text-[14px] text-ink-3">{k}</p><p className="text-[16px]">{NOT_SET}</p></div>)}
          <CopyRow label="Amount" value={pkr(invoice.amount)} copy={String(invoice.amount)} />
          <CopyRow label="Write as reference" value={invoice.number} />
        </div>
        <form id="pay" className="space-y-4 pb-2" onSubmit={send}>
          <p className="pt-1 text-[16px] font-semibold leading-snug">2. Come back and tell us which transfer is yours</p>
          {fields}
        </form>
      </div>
    </FootSheet>
  );
  return (
    <Modal open onClose={onClose} title={title} width={480}>
      <div className="space-y-5">
        {notReady}
        <div>
          <p className="text-sm font-medium">1. Send {pkr(invoice.amount)} from your bank or wallet app</p>
          <dl className="mt-2 divide-y divide-line rounded-[12px] border border-line text-sm">
            {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-3 py-2"><dt className="text-ink-3">{k}</dt><dd className="break-all text-right font-medium">{v || NOT_SET}</dd></div>)}
            <div className="flex justify-between gap-4 px-3 py-2"><dt className="text-ink-3">Write as reference</dt><dd className="font-medium">{invoice.number}</dd></div>
          </dl>
        </div>
        <form className="space-y-3" onSubmit={send}>
          <p className="text-sm font-medium">2. Tell us which transfer is yours</p>
          {fields}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>Not now</Button>
            <Button variant="dark" type="submit" disabled={disabled}>{word}</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

export function CancelModal({ open, onClose, view }: { open: boolean; onClose: () => void; view: BillingView }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const last = view.periodEnd ? fmtLongDate(addDays(view.endsOn, -1)) : `the end of your free trial, ${fmtLongDate(view.trialEndsAt)}`;
  const early = !!view.periodEnd && view.endsOn > view.periodEnd;
  return (
    <Modal open={open} onClose={onClose} title="Cancel Nafaro" width={460}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await act(() => api.post("/api/billing/cancel", { reason }), { title: "Your plan is cancelled", body: `Everything works until ${last}.` });
        setBusy(false);
        if (ok) onClose();
      }}>
        {early && <p className="text-sm text-ink-2 app:text-[15px] app:leading-snug">Nafaro runs for at least {PRICING.minMonths} months from your first invoice, so your monthly invoices go on until then.</p>}
        <p className="text-sm text-ink-2 app:text-[15px] app:leading-snug">Everything keeps working until {last}. After that you can still see and export your records, and you can come back any time.</p>
        <p className="text-sm text-ink-2 app:text-[15px] app:leading-snug">If Nafaro controls your fingerprint door, members who are paid up on that day stay let in. Change the machine&apos;s cloud settings when you want it to work on its own.</p>
        <Field label="Why are you leaving? (optional)"><textarea className={`${inputCls} h-20 py-2 app:h-28 app:py-3`} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex justify-end gap-2 app:[&>*]:flex-1 app:[&>*]:px-2">
          <Button type="button" onClick={onClose}>Keep Nafaro</Button>
          <Button variant="danger" type="submit" disabled={busy}>Cancel my plan</Button>
        </div>
      </form>
    </Modal>
  );
}

/** The state of the plan in words. */
export function headline(v: BillingView, today: string): { title: string; body: string } {
  const open = v.invoices.filter((i) => i.status === "open");
  if (v.pausedReason) return { title: "Nafaro has paused this gym", body: `Reason: ${v.pausedReason}. You can still see and export everything. Contact us to sort it out.` };
  if (v.status === "cancelled") return { title: "Your plan has ended", body: "Your records are kept. You can see and export them, or start again." };
  if (v.status === "suspended") return open.length
    ? { title: "Your plan has stopped", body: "Pay the invoice below and everything works again as soon as we've checked it. Until then you can see and export everything, and your door keeps letting in members who were paid up." }
    : { title: "We're checking your payment", body: "Everything works again as soon as we've seen the money in our account." };
  if (v.cancelAtPeriodEnd) return { title: "Your plan is cancelled", body: `Everything works until ${fmtLongDate(v.periodEnd ? addDays(v.endsOn, -1) : v.trialEndsAt)}.${v.periodEnd && v.endsOn > v.periodEnd ? " Your monthly invoices go on until then." : ""}` };
  if (v.status === "past_due") return { title: "An invoice is overdue", body: `Pay it by ${fmtLongDate(addDays(open.map((i) => i.dueDate).sort()[0] ?? today, PRICING.suspendAfterDays))}, or adding members and payments stops until it's paid.` };
  if (v.status === "trialing") return { title: v.trialDaysLeft ? `${v.trialDaysLeft} ${v.trialDaysLeft === 1 ? "day" : "days"} left in your free trial` : "Your free trial ends today", body: `Every feature is open. Your first invoice comes on ${fmtLongDate(v.trialEndsAt)}, and you have ${PRICING.payWithinDays} days to pay it.` };
  return { title: `${PLAN_LABEL[v.plan]} plan`, body: v.periodEnd ? `This month runs until ${fmtLongDate(addDays(v.periodEnd, -1))}.` : "" };
}
