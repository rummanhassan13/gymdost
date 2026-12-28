"use client";
import { AlertTriangle, CalendarCheck, Clock, Clock3 } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Avatar, Button, cx, Field, inputCls, StatusBadge } from "@/components/ui";
import { fmtDate, fmtLongDate, fmtTime, pkr } from "@/lib/format";
import { METHOD_LABEL, type Member, type Payment, type PayMethod } from "@/lib/types";
import { BOWL, BOWL_WIDTH, DOT } from "../../logo-shapes";
import { usePaymentForm, type Recorded } from "../../payment-form";
import { MethodPick } from "../MethodPick";
import { Foot, useLeaveSheet } from "../sheet";

const METHODS = Object.keys(METHOD_LABEL) as PayMethod[];
const Note = ({ children, bad }: { children: ReactNode; bad?: boolean }) => (
  <p role={bad ? "alert" : undefined} className={cx("flex gap-2.5 rounded-[14px] px-3.5 py-3 text-[15px] leading-snug", bad ? "bg-overdue-soft text-overdue" : "bg-due-soft text-due")}><AlertTriangle size={18} aria-hidden className="mt-px shrink-0" /> <span className="min-w-0">{children}</span></p>
);

/** The form inside the sheet. What the payment does and the one button never leave the screen. */
export function PaymentFormPhone({ member, payments, onChange, onDone }: { member: Member; payments: Payment[]; onChange?: () => void; onDone: (d: Recorded) => void }) {
  const f = usePaymentForm({ member, payments, onDone });
  const { m, r } = f;
  const id = useId();
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void f.submit(); }}>
      <div className="flex items-center gap-3">
        <Avatar name={m.name} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-semibold leading-tight">{m.name}</p>
          <p className="mt-0.5 text-[14px] leading-snug text-ink-3">{m.planName} · {pkr(m.price)} · due {fmtDate(m.dueDate)}</p>
        </div>
        {onChange ? <button type="button" className="-mr-1 flex h-11 shrink-0 items-center px-1 text-[15px] font-medium underline underline-offset-4" onClick={onChange}>Change</button> : <StatusBadge status={m.status} />}
      </div>
      {f.already && <Note>{pkr(f.already.amount)} was already recorded today at {fmtTime(f.already.paidAt)} by {f.already.recordedName}, receipt {f.already.receiptNo}. Record another only if they paid again.</Note>}

      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium">Amount<span className="sr-only"> (PKR)</span></label>
        <div className="flex items-baseline gap-2.5 rounded-[16px] border border-edge px-4 pb-2.5 pt-3 focus-within:border-iron">
          <span aria-hidden className="font-display text-[20px] font-bold text-ink-3">PKR</span>
          <input id={id} className="num w-full min-w-0 bg-transparent font-display text-[36px] font-extrabold leading-none tracking-[-0.03em] outline-none placeholder:text-[20px] placeholder:font-bold placeholder:tracking-normal placeholder:text-ink-3 focus-visible:shadow-none" inputMode="numeric" autoComplete="off" enterKeyHint="done"
            value={f.shown} placeholder={f.free ? "Nothing to pay" : ""} onChange={(e) => f.setAmount(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
        </div>
        {f.credit && <p className="mt-2 text-[15px] leading-snug text-ink-2">{f.credit}</p>}
      </div>

      {!f.free && <MethodPick value={f.method} onChange={f.setMethod} options={METHODS} />}
      {f.method !== "cash" && !f.free && (
        <Field label={f.method === "card" ? "Transaction ID (if there is one)" : "Transaction ID"} hint="From the receipt. Stops the same transfer being recorded twice.">
          <input className={inputCls} value={f.ref} onChange={(e) => f.setRef(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
        </Field>
      )}

      {f.isShort && !f.tooMuch && (
        <fieldset className="space-y-1">
          <legend className="mb-1.5 text-sm font-medium">This is {pkr(r.short)} less than what&apos;s due</legend>
          {([["part", "Part payment", `The date moves once the other ${pkr(r.short)} is paid.`],
            ["full", f.boss ? "Accept it as the full fee" : "Ask to accept it as the full fee", f.boss ? `${pkr(r.short)} is let off and the membership renews.` : "The owner or manager decides. Nothing is recorded until they do."]] as const).map(([k, title, text]) => (
            <label key={k} className="flex cursor-pointer items-start gap-3 rounded-[14px] px-3.5 py-3 has-[:checked]:bg-chalk">
              <input type="radio" name={`${id}s`} className="mt-0.5 size-5 shrink-0 accent-iron" checked={f.short === k} onChange={() => f.setShort(k)} />
              <span className="min-w-0 text-[15px] leading-snug"><span className="block text-[16px] font-medium">{title}</span><span className="text-ink-3">{text}</span></span>
            </label>
          ))}
          {f.asFull && <div className="pt-2"><Field label="Reason"><input className={inputCls} value={f.reason} onChange={(e) => f.setReason(e.target.value)} maxLength={300} enterKeyHint="done" placeholder="e.g. Agreed discount for a student" /></Field></div>}
        </fieldset>
      )}
      {f.error && <Note bad>{f.error}</Note>}
      <p className="text-[14px] leading-snug text-ink-3">Payments can&apos;t be deleted. If there&apos;s a mistake, the owner can reverse it with a reason.</p>

      <Foot note={<Outcome f={f} />}>
        <Button type="submit" variant="primary" size="lg" className="w-full !whitespace-normal text-center leading-tight" disabled={f.busy || f.missing}>{f.button}</Button>
      </Foot>
    </form>
  );
}

/** What pressing the button does, right above it. */
function Outcome({ f }: { f: ReturnType<typeof usePaymentForm> }) {
  const { m, r } = f;
  if (f.tooMuch) return <p role="alert" className="font-medium text-overdue">That would pay for {r.cycles * m.planMonths} months. Check the amount.</p>;
  if (f.isShort && !f.asFull) return <p className="flex items-start gap-2 text-due"><Clock size={18} aria-hidden className="mt-px shrink-0" /> <span>The due date stays {fmtLongDate(m.dueDate)}.</span></p>;
  if (f.isShort) return <p className="flex items-start gap-2 text-due"><Clock size={18} aria-hidden className="mt-px shrink-0" /> <span>{f.reason.trim().length < 3 ? "Give a reason first." : f.boss ? "Renews as if the full fee was paid." : "Sent to the owner or manager. Nothing is recorded yet."}</span></p>;
  if (!r.cycles) return <p className="text-ink-3">Enter the amount.</p>;
  return (
    <p className="flex items-start gap-2 text-paid">
      <CalendarCheck size={18} aria-hidden className="mt-px shrink-0" />
      <span><span className="font-semibold">Paid until {fmtLongDate(r.periodTo)}</span>{r.cycles > 1 && `, ${r.cycles} times the fee`}.{r.creditAfter > 0 && ` ${pkr(r.creditAfter)} stays as credit.`}{m.status === "lapsed" && " It had lapsed, so it starts again today."}{f.needsRef && <span className="block text-ink-2">Enter the transaction ID to record it.</span>}</span>
    </p>
  );
}

/** Recorded: the dot falls into the bowl of the logo, then on to the next one. */
export function RecordedPhone({ done, onClose, onAgain }: { done: Recorded; onClose: () => void; onAgain: () => void }) {
  const leave = useLeaveSheet() ?? onClose;
  return (
    <div>
      <div className="flex flex-col items-center px-2 pb-7 pt-5 text-center" role="status">
        {done.paymentId ? (
          <svg width={112} height={106} viewBox="215 200 824 760" aria-hidden className="overflow-visible">
            <path d={BOWL} fill="none" stroke="#18252b" strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
            <circle cx={DOT.x} cy={DOT.y} r={DOT.r} fill="#f2a900" className="dot-drop" />
          </svg>
        ) : <span aria-hidden className="flex size-20 items-center justify-center rounded-full bg-chalk"><Clock3 size={36} /></span>}
        <p className="mt-5 max-w-[34ch] text-[17px] leading-snug">{done.body}</p>
      </div>
      <Foot>
        <div className="space-y-2.5">
          <Button variant="primary" size="lg" className="w-full" onClick={leave}>Done</Button>
          <div className="flex gap-2.5 [&>*]:flex-1">
            {done.paymentId && <Link href={`/app/payments/${done.paymentId}`} onClick={onClose} className="inline-flex h-12 items-center justify-center rounded-[12px] border border-line-strong text-[16px] font-medium active:bg-chalk">Receipt</Link>}
            <Button onClick={onAgain} className="app:!px-2">Record another</Button>
          </div>
        </div>
      </Foot>
    </div>
  );
}
