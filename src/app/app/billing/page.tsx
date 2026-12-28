"use client";

import { Check, FileText } from "lucide-react";
import Link from "next/link";
import { CancelModal, headline, invoiceLabel, movedWhy, PayModal, subTone, useBilling } from "@/components/billing";
import { BillingPhone } from "@/components/phone/screens/Billing";
import { usePhone } from "@/components/phone/use-phone";
import { Button, Empty, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import { SUB_LABEL } from "@/lib/billing-types";
import { addDays } from "@/lib/dates";
import { fmtDate, fmtLongDate, num, pkr } from "@/lib/format";
import { PLAN_LABEL, PRICE_TEXT, PRICING } from "@/lib/pricing";

export default function BillingPage() {
  return usePhone() ? <BillingPhone /> : <BillingWide />;
}
function BillingWide() {
  const { v, error, owner, today, paying, setPaying, cancel, setCancel, busy, choose, restart, payOnline } = useBilling();

  if (error) return <><PageHead title="Billing" /><Panel><Empty title={error.message} /></Panel></>;
  if (!v) return <><PageHead title="Billing" /><Panel><p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p></Panel></>;
  const h = headline(v, today);

  return (
    <>
      <PageHead title="Billing" sub="What you pay Nafaro. Your members' fees go straight to you and never pass through us." />
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Panel className="p-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={subTone[v.status]}>{SUB_LABEL[v.status]}</Pill>{v.nextPlan && <Pill>{PLAN_LABEL[v.nextPlan]} from the next invoice</Pill>}</div>
          <h2 className="mt-3 text-[22px] font-bold leading-tight">{h.title}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{h.body}</p>
          {owner && !v.pausedReason && (
            <div className="mt-4 flex flex-wrap gap-2">
              {(v.status === "cancelled" || v.cancelAtPeriodEnd) && <Button variant="primary" disabled={busy} onClick={restart}>{v.status === "cancelled" ? "Start again" : "Keep Nafaro"}</Button>}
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
              {v.estimate.moved && <p className="mt-2 rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due">{movedWhy(v.estimate)}</p>}
            </>
          ) : <p className="mt-1 text-[15px] text-ink-2">None. Your plan {v.status === "cancelled" ? "has ended" : "is cancelled"}.</p>}
        </Panel>
      </div>

      <Panel className="mt-4 overflow-hidden">
        <PanelHead title="Invoices" />
        {v.invoices.length === 0 ? <Empty title="No invoices yet" body="The first one comes when your free trial ends." /> : (
          <ul className="divide-y divide-line">
            {v.invoices.map((i) => { const label = invoiceLabel(i, today); return (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 text-sm">
                <div className="min-w-[200px] flex-1">
                  <p className="font-medium">{pkr(i.amount)} <span className="font-normal text-ink-3">· {fmtDate(i.periodStart)} to {fmtLongDate(addDays(i.periodEnd, -1))}</span></p>
                  <p className="text-xs text-ink-3">{i.number} · {PLAN_LABEL[i.plan]} · {num(i.activeMembers)} active members{i.status === "submitted" && ` · transaction ${i.ref}`}</p>
                  {i.note && <p className="mt-0.5 text-xs text-ink-2">{i.note}</p>}
                  {i.status === "open" && i.sentBackReason && <p className="mt-1 text-xs font-medium text-overdue">We couldn&apos;t find your transfer: {i.sentBackReason}. Check the transaction ID and enter it again.</p>}
                </div>
                <Pill tone={label.tone}>{label.text}</Pill>
                {i.testMoney && <Pill tone="dark">Test money</Pill>}
                <Link href={`/app/billing/invoice/${i.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-[13px] text-ink-2 hover:bg-chalk"><FileText size={14} /> View</Link>
                {owner && i.status === "open" && (
                  <>
                    {v.online && <Button size="sm" disabled={busy} onClick={() => payOnline(i)}>{v.online.label}</Button>}
                    <Button size="sm" variant="primary" onClick={() => setPaying(i)}>Pay</Button>
                  </>
                )}
              </li>
            ); })}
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
