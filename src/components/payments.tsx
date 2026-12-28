"use client";
import { AlertTriangle, CheckCircle2, Printer } from "lucide-react";
import { useId, useRef, useState } from "react";
import { api, ApiError, refresh, useApi } from "@/lib/api";
import { todayIn } from "@/lib/dates";
import { digitsOnly, fmtDate, fmtLongDate, fmtTime, pkr } from "@/lib/format";
import { amountDue, computeRenewal, MAX_MONTHS } from "@/lib/renewal";
import { toast } from "@/lib/toast";
import { type Member, METHOD_LABEL, type Payment, type PayMethod } from "@/lib/types";
import { MemberPicker } from "./gym";
import { useCan, useCanWrite, useGym, useToday } from "./session";
import { Avatar, Button, cx, Field, inputCls, Modal, StatusBadge } from "./ui";

const NEEDS_REF: PayMethod[] = ["raast", "wallet", "bank"];
/** A random key. crypto.randomUUID only exists on https pages, and a gym may open the app on its own network. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
interface Result { paymentId: string; receiptNo: number; renewed: boolean; dueDate: string; short: number; creditAfter: number; messageId: string | null }

/** Records a payment for one member. Without memberId it asks who paid first. */
export function RecordPaymentModal({ open, onClose, memberId }: { open: boolean; onClose: () => void; memberId?: string }) {
  if (!open) return null; // a fresh form every time it opens
  return <RecordPayment onClose={onClose} memberId={memberId} />;
}

function RecordPayment({ onClose, memberId }: { onClose: () => void; memberId?: string }) {
  const [picked, setPicked] = useState<Member | null>(null);
  const [done, setDone] = useState<{ title: string; body: string; paymentId?: string } | null>(null);
  const id = memberId ?? picked?.id ?? null;
  const { data, error } = useApi<{ member: Member; payments: Payment[] }>(id && `/api/members/${id}`, { keepPreviousData: false });
  const canWrite = useCanWrite();

  return (
    <Modal open onClose={onClose} title={done ? done.title : "Record a payment"}>
      {done ? (
        <div className="space-y-5">
          <p className="flex items-start gap-3 text-[15px]"><CheckCircle2 size={22} className="mt-0.5 shrink-0 text-paid" /> <span>{done.body}</span></p>
          <div className="flex flex-wrap justify-end gap-2">
            {done.paymentId && <a href={`/app/payments/${done.paymentId}`} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong px-4 text-sm font-medium hover:bg-chalk"><Printer size={16} /> Print receipt</a>}
            <Button variant="dark" onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : !canWrite ? <p className="text-sm text-ink-2">Nothing can be changed right now, so payments can&apos;t be recorded.</p>
        : !id ? <MemberPicker onPick={setPicked} autoFocus />
        : error && !data ? <p className="text-sm text-overdue" role="alert">{error.message}</p>
        : !data ? <p className="py-6 text-center text-sm text-ink-3">Loading…</p>
        : data.member.status === "archived" ? <p className="text-sm text-ink-2">{data.member.name} has left the gym. Bring them back before taking a payment.</p>
        : <PaymentForm key={data.member.id} member={data.member} payments={data.payments ?? []} onClose={onClose} onChange={memberId ? undefined : () => setPicked(null)} onDone={setDone} />}
    </Modal>
  );
}

function PaymentForm({ member: m, payments, onClose, onChange, onDone }: { member: Member; payments: Payment[]; onClose: () => void; onChange?: () => void; onDone: (d: { title: string; body: string; paymentId?: string }) => void }) {
  const today = useToday(), { timezone } = useGym(), boss = useCan("override");
  const [typed, setTyped] = useState<string | null>(null);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [ref, setRef] = useState("");
  const [short, setShort] = useState<"part" | "full">("part");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(newKey); // one key for the life of this form: pressing again never records twice
  const inFlight = useRef(false);
  const group = useId();

  const due = amountDue(m);
  const amount = typed === null ? due : Number(typed || 0);
  const free = due === 0 && typed === null;
  const r = computeRenewal({ amount, price: m.price, months: m.planMonths, credit: m.credit, dueDate: m.dueDate, anchorDay: m.anchorDay, lapsed: m.status === "lapsed", today });
  const tooMuch = r.cycles > 1 && r.cycles * m.planMonths > MAX_MONTHS;
  const isShort = r.cycles === 0 && amount > 0;
  const asFull = isShort && short === "full";
  const asking = asFull && !boss;
  const already = payments.find((p) => p.status === "confirmed" && todayIn(timezone, new Date(p.paidAt)) === today);
  const missing = (amount <= 0 && !free) || tooMuch || (NEEDS_REF.includes(method) && !free && !ref.trim()) || (asFull && reason.trim().length < 3);

  const submit = async () => {
    if (inFlight.current || missing) return;
    inFlight.current = true; setBusy(true); setError("");
    const how = { amount, method: free ? "cash" : method, ...(method !== "cash" && ref.trim() && !free ? { ref: ref.trim() } : {}) };
    try {
      if (asking) {
        await api.post("/api/approvals", { memberId: m.id, kind: "accept_short", payload: how, reason: reason.trim() });
        onDone({ title: "Request sent", body: `The owner or manager will see your request under Requests. Nothing is recorded for ${m.name} until they accept it.` });
      } else {
        const p = await api.post<Result>("/api/payments", { memberId: m.id, ...how, idempotencyKey: key, ...(asFull ? { acceptShort: true, acceptReason: reason.trim() } : {}) });
        onDone({
          title: `Receipt ${p.receiptNo} recorded`, paymentId: p.paymentId,
          body: (p.renewed ? `${m.name} is paid until ${fmtLongDate(p.dueDate)}.${p.creditAfter > 0 ? ` ${pkr(p.creditAfter)} stays as credit.` : ""}` : `${pkr(amount)} recorded for ${m.name}. ${pkr(p.short)} is still needed before the due date moves.`)
            + (p.messageId ? " Their WhatsApp receipt is ready to send." : ""),
        });
      }
      void refresh();
    } catch (e) {
      const offline = e instanceof ApiError && e.status === 0;
      setError(offline && !asking ? "No connection, so we don't know if it was saved. Press the button again when you're back online: it won't be recorded twice." : e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      if (!(e instanceof ApiError)) console.error(e);
    } finally { inFlight.current = false; setBusy(false); }
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="flex items-center gap-3 rounded-[12px] bg-chalk p-3">
        <Avatar name={m.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{m.name}</p>
          <p className="text-xs text-ink-3">{m.planName} · {pkr(m.price)} · due {fmtDate(m.dueDate)}</p>
        </div>
        <StatusBadge status={m.status} />
        {onChange && <button type="button" className="text-xs text-ink-3 underline" onClick={onChange}>Change</button>}
      </div>
      {m.credit !== 0 && (
        <p className="text-sm text-ink-2">{m.credit > 0 ? `${pkr(m.credit)} already paid towards the next fee, so ${pkr(due)} is left.` : `Owes ${pkr(-m.credit)} from before, so ${pkr(due)} is needed in all.`}</p>
      )}
      {already && (
        <p className="flex gap-2 rounded-[10px] bg-due-soft px-3 py-2.5 text-sm text-due"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> {pkr(already.amount)} was already recorded today at {fmtTime(already.paidAt)} by {already.recordedName}, receipt {already.receiptNo}. Record another only if they paid again.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (PKR)">
          <input className={inputCls} inputMode="numeric" value={typed ?? (due || "")} placeholder={free ? "Nothing to pay" : ""} onChange={(e) => setTyped(digitsOnly(e.target.value).slice(0, 8))} onFocus={(e) => e.target.select()} />
        </Field>
        <Field label="Paid by">
          <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      {method !== "cash" && !free && (
        <Field label={method === "card" ? "Transaction ID (if there is one)" : "Transaction ID"} hint="From the receipt. Stops the same transfer being recorded twice.">
          <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} autoComplete="off" />
        </Field>
      )}

      {tooMuch ? <p className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue" role="alert">That would pay for {r.cycles * m.planMonths} months. Check the amount.</p>
        : isShort ? (
          <fieldset className="space-y-2.5 rounded-[10px] bg-due-soft px-3 py-3 text-sm text-due">
            <legend className="sr-only">Less than the fee</legend>
            <p className="font-medium">This is {pkr(r.short)} less than what&apos;s due. The due date stays {fmtLongDate(m.dueDate)}.</p>
            <label className="flex gap-2"><input type="radio" name={group} checked={short === "part"} onChange={() => setShort("part")} /> <span>Record it as a part payment. The date moves once the other {pkr(r.short)} is paid.</span></label>
            <label className="flex gap-2"><input type="radio" name={group} checked={short === "full"} onChange={() => setShort("full")} /> <span>{boss ? `Accept it as the full fee. ${pkr(r.short)} is let off and the membership renews.` : "Ask the owner or manager to accept it as the full fee. Nothing is recorded until they do."}</span></label>
            {asFull && <div className="text-ink"><Field label="Reason"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Agreed discount for a student" /></Field></div>}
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
        <Button type="submit" variant="dark" disabled={busy || missing}>
          {busy ? "Saving…" : asking ? "Send request" : free ? "Renew with nothing to pay" : asFull ? `Accept ${pkr(amount)} as the full fee` : isShort ? `Record ${pkr(amount)} as part payment` : `Record ${pkr(amount)}`}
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
        <p className={cx("rounded-[10px] bg-chalk px-3 py-2.5 text-sm")}>Receipt {p.receiptNo}{p.memberName && ` · ${p.memberName}`} · <span className="font-medium">{pkr(p.amount)}</span> · {fmtDate(p.paidAt)}</p>
        <p className="text-sm text-ink-2">It stays in the ledger, marked reversed. {p.cycles > 0 ? "The months it paid for are taken off the due date." : "The due date doesn't change, but this money no longer counts towards the fee."}</p>
        {allowed && canWrite ? (
          <>
            <Field label="Reason" hint="Saved in the audit trail"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Entered twice by mistake" /></Field>
            {error && <p className="text-sm text-overdue" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={onClose}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={busy || reason.trim().length < 3}>{busy ? "Reversing…" : "Reverse payment"}</Button>
            </div>
          </>
        ) : <p className="text-sm text-overdue">{allowed ? "Nothing can be changed right now." : "Only the owner can reverse a payment."}</p>}
      </form>
    </Modal>
  );
}
