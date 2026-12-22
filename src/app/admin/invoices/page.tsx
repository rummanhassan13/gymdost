"use client";
import Link from "next/link";
import { useState } from "react";
import { ReasonForm } from "@/components/AdminShell";
import { InvoiceActions } from "@/components/InvoiceActions";
import { Button, cx, Empty, Modal, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { AdminInvoice, PaymentProblem } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { INVOICE_LABEL } from "@/lib/billing-types";
import { fmtDate, fmtDateTime, num, pkr } from "@/lib/format";

const PROBLEM: Record<string, string> = { no_invoice: "Doesn't belong to any invoice", wrong_amount: "The amount doesn't match the invoice", already_paid: "The invoice was already paid. Refund this one", void: "The invoice was cancelled. Refund this one" };

export default function AdminInvoices() {
  const [status, setStatus] = useState<"submitted" | "open" | "all">("submitted");
  const { data, error } = useApi<{ invoices: AdminInvoice[]; problems: PaymentProblem[] }>(`/api/admin/invoices?status=${status}`);
  const [fix, setFix] = useState<PaymentProblem | null>(null);
  return (
    <>
      <PageHead title="Invoices" sub="Transfers from gyms are checked by hand against GymDost's own account." />
      {!!data?.problems.length && (
        <Panel className="mb-4 border-overdue/40">
          <PanelHead title="Online payments that need you" />
          <ul className="divide-y divide-line text-sm">
            {data.problems.map((p) => (
              <li key={p.provider + p.eventId} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="min-w-[220px] flex-1">{PROBLEM[p.outcome]}<span className="block text-xs text-ink-3">{[p.gym, p.number, `${pkr(p.amount)}${p.expected !== null && p.expected !== p.amount ? ` instead of ${pkr(p.expected)}` : ""}`, p.paymentRef, fmtDateTime(p.receivedAt)].filter(Boolean).join(" · ")}</span></span>
                <Button size="sm" onClick={() => setFix(p)}>Dealt with</Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel className="overflow-hidden">
        <div className="flex gap-1 border-b border-line p-3">
          {([["submitted", "To check"], ["open", "Not paid yet"], ["all", "All"]] as const).map(([v, l]) => <button key={v} aria-pressed={status === v} onClick={() => setStatus(v)} className={cx("h-8 rounded-full px-3 text-[13px]", status === v ? "bg-iron text-white" : "text-ink-2 hover:bg-chalk")}>{l}</button>)}
        </div>
        {error ? <Empty title={error.message} /> : !data ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : data.invoices.length === 0 ? <Empty title={status === "submitted" ? "Nothing to check" : "No invoices here"} /> : (
          <ul className="divide-y divide-line text-sm">
            {data.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <span className="min-w-[230px] flex-1"><Link href={`/admin/gyms/${i.gymId}`} className="font-medium hover:underline">{i.gym}</Link><span className="block text-xs text-ink-3">{i.number} · {num(i.activeMembers)} active members · due {fmtDate(i.dueDate)}</span></span>
                <span className="min-w-[200px]"><span className="font-semibold">{pkr(i.amount)}</span>{i.ref && <span className="block text-xs text-ink-2">{i.method === "raast" ? "Raast" : i.method === "online" ? "Online" : "Bank"} · <span className="font-mono">{i.ref}</span>{i.submittedAt && ` · ${fmtDateTime(i.submittedAt)}`}</span>}</span>
                {i.testMoney && <Pill tone="dark">Test money</Pill>}
                {status !== "submitted" && <Pill tone={i.status === "paid" ? "ok" : i.status === "void" ? "neutral" : "warn"}>{INVOICE_LABEL[i.status]}</Pill>}
                <InvoiceActions invoice={i} gym={i.gym} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Modal open={!!fix} onClose={() => setFix(null)} title="Dealt with" width={420}>
        <ReasonForm label="What did you do?" hint="For example: refunded in the payment company's dashboard." button="Done" onDone={async (note) => { if (await act(() => api.post("/api/admin/payment-problems", { provider: fix!.provider, eventId: fix!.eventId, note }), { title: "Noted" })) setFix(null); }} />
      </Modal>
    </>
  );
}
