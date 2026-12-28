"use client";
import { AlertTriangle, CheckCircle2, Printer } from "lucide-react";
import { useId, useState } from "react";
import { api, ApiError, refresh, useApi } from "@/lib/api";
import { fmtDate, fmtLongDate, fmtTime, pkr } from "@/lib/format";
import { toast } from "@/lib/toast";
import { type Member, METHOD_LABEL, type Payment, type PayMethod } from "@/lib/types";
import { MemberPicker } from "./gym";
import { usePaymentForm, type Recorded } from "./payment-form";
import { Waiting } from "./phone/kit";
import { MemberPick } from "./phone/MemberPick";
import { PaymentFormPhone, RecordedPhone } from "./phone/screens/RecordPayment";
import { Actions } from "./phone/sheet";
import { usePhone } from "./phone/use-phone";
import { useCan, useCanWrite } from "./session";
import { Avatar, Button, cx, Field, inputCls, Modal, StatusBadge } from "./ui";

/** Records a payment for one member. Without memberId it asks who paid first. */
export function RecordPaymentModal({ open, onClose, memberId }: { open: boolean; onClose: () => void; memberId?: string }) {
  if (!open) return null; // a fresh form every time it opens
  return <RecordPayment onClose={onClose} memberId={memberId} />;
}

function RecordPayment({ onClose, memberId }: { onClose: () => void; memberId?: string }) {
  const phone = usePhone();
  const [given, setGiven] = useState(memberId ?? null); // "Record another" forgets it and asks who
  const [picked, setPicked] = useState<Member | null>(null);
  const [done, setDone] = useState<Recorded | null>(null);
  const id = given ?? picked?.id ?? null;
  const { data, error } = useApi<{ member: Member; payments: Payment[] }>(id && `/api/members/${id}`, { keepPreviousData: false });
  const canWrite = useCanWrite();
  const again = () => { setGiven(null); setPicked(null); setDone(null); };
  const change = given ? undefined : () => setPicked(null);

  return (
    <Modal open onClose={onClose} title={done ? done.title : "Record a payment"}>
      {done ? (phone ? <RecordedPhone done={done} onClose={onClose} onAgain={again} /> : (
        <div className="space-y-5">
          <p className="flex items-start gap-3 text-[15px]"><CheckCircle2 size={22} className="mt-0.5 shrink-0 text-paid" /> <span>{done.body}</span></p>
          <div className="flex flex-wrap justify-end gap-2">
            {done.paymentId && <a href={`/app/payments/${done.paymentId}`} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong px-4 text-sm font-medium hover:bg-chalk"><Printer size={16} /> Print receipt</a>}
            <Button variant="dark" onClick={onClose}>Done</Button>
          </div>
        </div>
      )) : !canWrite ? <p className="text-sm text-ink-2 app:text-[16px]">Nothing can be changed right now, so payments can&apos;t be recorded.</p>
        : !id ? (phone ? <MemberPick onPick={setPicked} /> : <MemberPicker onPick={setPicked} autoFocus />)
        : error && !data ? <p className="text-sm text-overdue app:text-[16px]" role="alert">{error.message}</p>
        : !data ? (phone ? <div className="min-h-[46dvh]"><Waiting rows={4} /></div> : <p className="py-6 text-center text-sm text-ink-3">Loading…</p>)
        : data.member.status === "archived" ? <p className="text-sm text-ink-2 app:text-[16px]">{data.member.name} has left the gym. Bring them back before taking a payment.</p>
        : phone ? <PaymentFormPhone key={data.member.id} member={data.member} payments={data.payments ?? []} onChange={change} onDone={setDone} />
        : <PaymentForm key={data.member.id} member={data.member} payments={data.payments ?? []} onClose={onClose} onChange={change} onDone={setDone} />}
    </Modal>
  );
}

function PaymentForm({ member, payments, onClose, onChange, onDone }: { member: Member; payments: Payment[]; onClose: () => void; onChange?: () => void; onDone: (d: Recorded) => void }) {
  const f = usePaymentForm({ member, payments, onDone });
  const { m, boss, free, r, tooMuch, isShort, asFull, already, method, ref, short, reason, busy, error } = f;
  const group = useId();

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(); }}>
      <div className="flex items-center gap-3 rounded-[12px] bg-chalk p-3">
        <Avatar name={m.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{m.name}</p>
          <p className="text-xs text-ink-3">{m.planName} · {pkr(m.price)} · due {fmtDate(m.dueDate)}</p>
        </div>
        <StatusBadge status={m.status} />
        {onChange && <button type="button" className="text-xs text-ink-3 underline" onClick={onChange}>Change</button>}
      </div>
      {f.credit && <p className="text-sm text-ink-2">{f.credit}</p>}
      {already && (
        <p className="flex gap-2 rounded-[10px] bg-due-soft px-3 py-2.5 text-sm text-due"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> {pkr(already.amount)} was already recorded today at {fmtTime(already.paidAt)} by {already.recordedName}, receipt {already.receiptNo}. Record another only if they paid again.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (PKR)">
          <input className={inputCls} inputMode="numeric" value={f.shown} placeholder={free ? "Nothing to pay" : ""} onChange={(e) => f.setAmount(e.target.value)} onFocus={(e) => e.target.select()} />
        </Field>
        <Field label="Paid by">
          <select className={inputCls} value={method} onChange={(e) => f.setMethod(e.target.value as PayMethod)}>
            {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      {method !== "cash" && !free && (
        <Field label={method === "card" ? "Transaction ID (if there is one)" : "Transaction ID"} hint="From the receipt. Stops the same transfer being recorded twice.">
          <input className={inputCls} value={ref} onChange={(e) => f.setRef(e.target.value)} maxLength={60} autoComplete="off" />
        </Field>
      )}

      {tooMuch ? <p className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue" role="alert">That would pay for {r.cycles * m.planMonths} months. Check the amount.</p>
        : isShort ? (
          <fieldset className="space-y-2.5 rounded-[10px] bg-due-soft px-3 py-3 text-sm text-due">
            <legend className="sr-only">Less than the fee</legend>
            <p className="font-medium">This is {pkr(r.short)} less than what&apos;s due. The due date stays {fmtLongDate(m.dueDate)}.</p>
            <label className="flex gap-2"><input type="radio" name={group} checked={short === "part"} onChange={() => f.setShort("part")} /> <span>Record it as a part payment. The date moves once the other {pkr(r.short)} is paid.</span></label>
            <label className="flex gap-2"><input type="radio" name={group} checked={short === "full"} onChange={() => f.setShort("full")} /> <span>{boss ? `Accept it as the full fee. ${pkr(r.short)} is let off and the membership renews.` : "Ask the owner or manager to accept it as the full fee. Nothing is recorded until they do."}</span></label>
            {asFull && <div className="text-ink"><Field label="Reason"><input className={inputCls} value={reason} onChange={(e) => f.setReason(e.target.value)} maxLength={300} placeholder="e.g. Agreed discount for a student" /></Field></div>}
          </fieldset>
        ) : r.cycles > 0 && (
          <p className="rounded-[10px] bg-paid-soft px-3 py-2.5 text-sm text-paid">
            {m.status === "lapsed" && "The membership had lapsed, so it starts again today. "}
            Renews {r.cycles > 1 && `${r.cycles} times, `}until {fmtLongDate(r.periodTo)}.{r.creditAfter > 0 && ` ${pkr(r.creditAfter)} stays as credit.`}
          </p>
        )}
      {error && <p className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue" role="alert">{error}</p>}
      <p className="text-xs text-ink-3">Payments can&apos;t be deleted. If there&apos;s a mistake, the owner can reverse it with a reason.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="dark" disabled={busy || f.missing}>
          {f.button}
        </Button>
      </div>
    </form>
  );
}

/** Owner only: takes a payment back. Shown while `payment` is set. */
export function ReversePaymentModal({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  if (!payment) return null;
  return <ReversePayment key={payment.id} payment={payment} onClose={onClose} />;
}
function ReversePayment({ payment: p, onClose }: { payment: Payment; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const allowed = useCan("reverse"), canWrite = useCanWrite();
  const submit = async () => {
    setBusy(true); setError("");
    try {
      const r = await api.post<{ dueDate: string; credit: number }>(`/api/payments/${p.id}/reverse`, { reason: reason.trim() });
      toast({ tone: "info", title: `Receipt ${p.receiptNo} reversed`, body: `${p.memberName ?? "The member"} is now due ${fmtLongDate(r.dueDate)}.${r.credit < 0 ? ` They owe ${pkr(-r.credit)}, because a later payment had used this money.` : ""}` });
      void refresh();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Reverse this payment" width={460}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!busy && reason.trim().length >= 3) void submit(); }}>
        <p className={cx("rounded-[10px] bg-chalk px-3 py-2.5 text-sm app:rounded-[14px] app:px-4 app:py-3.5 app:text-[16px]")}>Receipt {p.receiptNo}{p.memberName && ` · ${p.memberName}`} · <span className="font-medium">{pkr(p.amount)}</span> · {fmtDate(p.paidAt)}</p>
        <p className="text-sm text-ink-2 app:text-[16px]">It stays in the ledger, marked reversed. {p.cycles > 0 ? "The months it paid for are taken off the due date." : "The due date doesn't change, but this money no longer counts towards the fee."}</p>
        {allowed && canWrite ? (
          <>
            <Field label="Reason" hint="Saved in the audit trail"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} enterKeyHint="done" placeholder="e.g. Entered twice by mistake" /></Field>
            {error && <p className="text-sm text-overdue app:text-[15px]" role="alert">{error}</p>}
            <Actions>
              <Button type="button" onClick={onClose}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={busy || reason.trim().length < 3}>{busy ? "Reversing…" : "Reverse payment"}</Button>
            </Actions>
          </>
        ) : <p className="text-sm text-overdue">{allowed ? "Nothing can be changed right now." : "Only the owner can reverse a payment."}</p>}
      </form>
    </Modal>
  );
}
