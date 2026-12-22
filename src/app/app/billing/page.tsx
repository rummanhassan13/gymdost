"use client";

import { Check, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useMe, useToday } from "@/components/session";
import { Button, Empty, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import { act, api, useApi } from "@/lib/api";
import { INVOICE_LABEL, SUB_LABEL, type BillingView, type Invoice } from "@/lib/billing-types";
import { addDays } from "@/lib/dates";
import { fmtDate, fmtLongDate, num, pkr } from "@/lib/format";
import { PLAN_LABEL, PRICE_TEXT, PRICING, type BillingPlan } from "@/lib/pricing";

const subTone = { trialing: "info", active: "ok", past_due: "warn", suspended: "bad", cancelled: "neutral" } as const;
const invTone = { open: "warn", submitted: "info", paid: "ok", void: "neutral" } as const;
const NOT_SET = "Not set yet";

function PayModal({ invoice, view, onClose }: { invoice: Invoice | null; view: BillingView; onClose: () => void }) {
  const [ref, setRef] = useState("");
  const [method, setMethod] = useState<"bank" | "raast">("raast");
  const [busy, setBusy] = useState(false);
  if (!invoice) return null;
  const p = view.payTo;
  const rows = [["Account title", p.title], ["Raast ID", p.raast], ["Bank", p.bank], ["Account number", p.account], ["IBAN", p.iban]].filter(([, v]) => v || !p.configured);
  return (
    <Modal open onClose={onClose} title={`Pay ${pkr(invoice.amount)}`} width={480}>
      <div className="space-y-5">
        {!p.configured && <p role="alert" className="rounded-[10px] bg-due-soft px-3 py-2.5 text-sm text-due">GymDost&apos;s account details aren&apos;t set up yet. Don&apos;t send money until you see them here. Contact us and we&apos;ll sort it out.</p>}
        <div>
          <p className="text-sm font-medium">1. Send {pkr(invoice.amount)} from your bank or wallet app</p>
          <dl className="mt-2 divide-y divide-line rounded-[12px] border border-line text-sm">
            {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-3 py-2"><dt className="text-ink-3">{k}</dt><dd className="break-all text-right font-medium">{v || NOT_SET}</dd></div>)}
            <div className="flex justify-between gap-4 px-3 py-2"><dt className="text-ink-3">Write as reference</dt><dd className="font-medium">{invoice.number}</dd></div>
          </dl>
        </div>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await act(() => api.post(`/api/billing/invoices/${invoice.id}/submit`, { ref, method }), { title: "Thank you. We'll check it", body: "The invoice shows as paid once we've seen the money in our account." });
          setBusy(false);
          if (ok) onClose();
        }}>
          <p className="text-sm font-medium">2. Tell us which transfer is yours</p>
          <Field label="How you paid">
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as "bank" | "raast")}>
              <option value="raast">Raast</option>
              <option value="bank">Bank transfer</option>
            </select>
          </Field>
          <Field label="Transaction ID" hint="On the receipt in your bank app. Each ID can be used once."><input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>Not now</Button>
            <Button variant="dark" type="submit" disabled={busy || ref.trim().length < 5}>{busy ? "Sending…" : "I've paid"}</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

function CancelModal({ open, onClose, view }: { open: boolean; onClose: () => void; view: BillingView }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const last = view.periodEnd ? fmtLongDate(addDays(view.periodEnd, -1)) : `the end of your free trial, ${fmtLongDate(view.trialEndsAt)}`;
  return (
    <Modal open={open} onClose={onClose} title="Cancel GymDost" width={460}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await act(() => api.post("/api/billing/cancel", { reason }), { title: "Your plan is cancelled", body: `Everything works until ${last}.` });
        setBusy(false);
        if (ok) onClose();
      }}>
        <p className="text-sm text-ink-2">Everything keeps working until {last}. After that you can still see and export your records, and you can come back any time.</p>
        <p className="text-sm text-ink-2">If GymDost controls your fingerprint door, members who are paid up on that day stay let in. Change the machine&apos;s cloud settings when you want it to work on its own.</p>
        <Field label="Why are you leaving? (optional)"><textarea className={`${inputCls} h-20 py-2`} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Keep GymDost</Button>
          <Button variant="danger" type="submit" disabled={busy}>Cancel my plan</Button>
        </div>
      </form>
    </Modal>
  );
}

function headline(v: BillingView, today: string): { title: string; body: string } {
  const open = v.invoices.filter((i) => i.status === "open");
  if (v.pausedReason) return { title: "GymDost has paused this gym", body: `Reason: ${v.pausedReason}. You can still see and export everything. Contact us to sort it out.` };
  if (v.status === "cancelled") return { title: "Your plan has ended", body: "Your records are kept. You can see and export them, or start again." };
  if (v.status === "suspended") return open.length
    ? { title: "Your plan has stopped", body: "Pay the invoice below and everything works again as soon as we've checked it. Until then you can see and export everything, and your door keeps letting in members who were paid up." }
    : { title: "We're checking your payment", body: "Everything works again as soon as we've seen the money in our account." };
  if (v.cancelAtPeriodEnd) return { title: "Your plan is cancelled", body: `Everything works until ${fmtLongDate(v.periodEnd ? addDays(v.periodEnd, -1) : v.trialEndsAt)}.` };
  if (v.status === "past_due") return { title: "An invoice is overdue", body: `Pay it by ${fmtLongDate(addDays(open.map((i) => i.dueDate).sort()[0] ?? today, PRICING.suspendAfterDays))}, or adding members and payments stops until it's paid.` };
  if (v.status === "trialing") return { title: v.trialDaysLeft ? `${v.trialDaysLeft} ${v.trialDaysLeft === 1 ? "day" : "days"} left in your free trial` : "Your free trial ends today", body: `Every feature is open. Your first invoice comes on ${fmtLongDate(v.trialEndsAt)}, and you have ${PRICING.payWithinDays} days to pay it.` };
  return { title: `${PLAN_LABEL[v.plan]} plan`, body: v.periodEnd ? `This month runs until ${fmtLongDate(addDays(v.periodEnd, -1))}.` : "" };
}

export default function BillingPage() {
  const me = useMe();
  const today = useToday();
  const owner = me.role === "owner";
  const { data: v, error } = useApi<BillingView>("/api/billing");
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: { title: string; body?: string }) => { setBusy(true); const r = await act(fn, ok); setBusy(false); return r; };

  if (error) return <><PageHead title="Billing" /><Panel><Empty title={error.message} /></Panel></>;
  if (!v) return <><PageHead title="Billing" /><Panel><p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p></Panel></>;
  const h = headline(v, today);
  const choose = (plan: BillingPlan) => run(() => api.post("/api/billing/plan", { plan }), { title: plan === "starter" && v.status !== "trialing" && v.plan !== "starter" ? "You'll move to Starter with your next invoice" : `You're on ${PLAN_LABEL[plan]}` });
  const restart = async () => {
    const r = await run(() => api.post<{ payFirst: boolean }>("/api/billing/restart"));
    if (r?.payFirst) setPaying(v.invoices.find((i) => i.status === "open") ?? null);
  };

  return (
    <>
      <PageHead title="Billing" sub="What you pay GymDost. Your members' fees go straight to you and never pass through us." />
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Panel className="p-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={subTone[v.status]}>{SUB_LABEL[v.status]}</Pill>{v.nextPlan && <Pill>{PLAN_LABEL[v.nextPlan]} from the next invoice</Pill>}</div>
          <h2 className="mt-3 text-[22px] font-semibold leading-tight">{h.title}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{h.body}</p>
          {owner && !v.pausedReason && (
            <div className="mt-4 flex flex-wrap gap-2">
              {(v.status === "cancelled" || v.cancelAtPeriodEnd) && <Button variant="primary" disabled={busy} onClick={restart}>{v.status === "cancelled" ? "Start again" : "Keep GymDost"}</Button>}
              {v.status !== "cancelled" && !v.cancelAtPeriodEnd && <Button variant="ghost" disabled={busy} onClick={() => setCancel(true)}>Cancel my plan</Button>}
            </div>
          )}
        </Panel>
        <Panel className="p-5">
          <p className="text-sm text-ink-3">{v.estimate ? `Next invoice, ${fmtLongDate(v.estimate.on)}` : "Next invoice"}</p>
          {v.estimate ? (
            <>
              <p className="mt-1 font-display text-[34px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>{pkr(v.estimate.amount)}</p>
              <p className="mt-2 text-sm text-ink-2">If you still have {num(v.activeMembers)} active {v.activeMembers === 1 ? "member" : "members"} that day. Members who left, are frozen or are over 30 days late don&apos;t count.</p>
              {v.estimate.moved && <p className="mt-2 rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due">{v.estimate.door ? "The fingerprint door is part of Standard and you have a machine switched on" : `Starter covers up to ${PRICING.starter.maxMembers} active members`}, so the next invoice will be on Standard.</p>}
            </>
          ) : <p className="mt-1 text-[15px] text-ink-2">None. Your plan {v.status === "cancelled" ? "has ended" : "is cancelled"}.</p>}
        </Panel>
      </div>

      <Panel className="mt-4 overflow-hidden">
        <PanelHead title="Invoices" />
        {v.invoices.length === 0 ? <Empty title="No invoices yet" body="The first one comes when your free trial ends." /> : (
          <ul className="divide-y divide-line">
            {v.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 text-sm">
                <div className="min-w-[200px] flex-1">
                  <p className="font-medium">{pkr(i.amount)} <span className="font-normal text-ink-3">· {fmtDate(i.periodStart)} to {fmtLongDate(addDays(i.periodEnd, -1))}</span></p>
                  <p className="text-xs text-ink-3">{i.number} · {PLAN_LABEL[i.plan]} · {num(i.activeMembers)} active members{i.status === "submitted" && ` · transaction ${i.ref}`}</p>
                  {i.note && <p className="mt-0.5 text-xs text-ink-2">{i.note}</p>}
                  {i.status === "open" && i.sentBackReason && <p className="mt-1 text-xs font-medium text-overdue">We couldn&apos;t find your transfer: {i.sentBackReason}. Check the transaction ID and enter it again.</p>}
                </div>
                <Pill tone={i.status === "open" && i.dueDate < today ? "bad" : invTone[i.status]}>{i.status === "open" ? (i.dueDate < today ? `Was due ${fmtDate(i.dueDate)}` : `Pay by ${fmtDate(i.dueDate)}`) : INVOICE_LABEL[i.status]}</Pill>
                {i.testMoney && <Pill tone="dark">Test money</Pill>}
                <Link href={`/app/billing/invoice/${i.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-[13px] text-ink-2 hover:bg-chalk"><FileText size={14} /> View</Link>
                {owner && i.status === "open" && (
                  <>
                    {v.online && <Button size="sm" disabled={busy} onClick={async () => { const r = await run(() => api.post<{ url: string }>(`/api/billing/invoices/${i.id}/pay`)); if (r) location.href = r.url; }}>{v.online.label}</Button>}
                    <Button size="sm" variant="primary" onClick={() => setPaying(i)}>Pay</Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {v.status !== "cancelled" && (
        <Panel className="mt-4">
          <PanelHead title="Plan" sub="Both plans have everything except the fingerprint door, which is on Standard." />
          <div className="grid gap-3 p-5 md:grid-cols-2">
            {(["starter", "standard"] as const).map((p) => {
              const chosen = (v.nextPlan ?? v.plan) === p;
              return (
                <div key={p} className={`rounded-[14px] border p-4 ${chosen ? "border-iron" : "border-line"}`}>
                  <p className="flex items-center gap-2 font-semibold">{PLAN_LABEL[p]} {chosen && <Pill tone="ok"><Check size={12} /> Yours</Pill>}</p>
                  <p className="mt-1 text-sm text-ink-2">{PRICE_TEXT[p]}</p>
                  {owner && !chosen && !v.pausedReason && <Button size="sm" className="mt-3" disabled={busy || (p === "starter" && v.activeMembers > PRICING.starter.maxMembers)} onClick={() => choose(p)}>Change to {PLAN_LABEL[p]}</Button>}
                  {!chosen && p === "starter" && v.activeMembers > PRICING.starter.maxMembers && <p className="mt-2 text-xs text-ink-3">You have {num(v.activeMembers)} active members.</p>}
                </div>
              );
            })}
          </div>
        </Panel>
      )}
      <PayModal key={paying?.id ?? "none"} invoice={paying} view={v} onClose={() => setPaying(null)} />
      <CancelModal open={cancel} onClose={() => setCancel(false)} view={v} />
    </>
  );
}
