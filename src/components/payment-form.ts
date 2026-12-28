"use client";
import { useRef, useState } from "react";
import { api, ApiError, refresh } from "@/lib/api";
import { todayIn } from "@/lib/dates";
import { digitsOnly, fmtLongDate, pkr } from "@/lib/format";
import { amountDue, computeRenewal, MAX_MONTHS } from "@/lib/renewal";
import type { Member, Payment, PayMethod } from "@/lib/types";
import { useCan, useGym, useToday } from "./session";

const NEEDS_REF: PayMethod[] = ["raast", "wallet", "bank"];
/** A random key. crypto.randomUUID only exists on https pages, and a gym may open the app on its own network. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
interface Result { paymentId: string; receiptNo: number; renewed: boolean; dueDate: string; short: number; creditAfter: number; messageId: string | null }
export interface Recorded { title: string; body: string; paymentId?: string }

/** Taking a payment from one member: what was typed, what it would do, and recording it exactly once. The two forms (computer and phone) only differ in looks. */
export function usePaymentForm({ member: m, payments, onDone }: { member: Member; payments: Payment[]; onDone: (d: Recorded) => void }) {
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

  const due = amountDue(m);
  const amount = typed === null ? due : Number(typed || 0);
  const free = due === 0 && typed === null;
  const r = computeRenewal({ amount, price: m.price, months: m.planMonths, credit: m.credit, dueDate: m.dueDate, anchorDay: m.anchorDay, lapsed: m.status === "lapsed", today });
  const tooMuch = r.cycles > 1 && r.cycles * m.planMonths > MAX_MONTHS;
  const isShort = r.cycles === 0 && amount > 0;
  const asFull = isShort && short === "full";
  const asking = asFull && !boss;
  const already = payments.find((p) => p.status === "confirmed" && todayIn(timezone, new Date(p.paidAt)) === today);
  const needsRef = NEEDS_REF.includes(method) && !free && !ref.trim();
  const missing = (amount <= 0 && !free) || tooMuch || needsRef || (asFull && reason.trim().length < 3);
  const button = busy ? "Saving…" : asking ? "Send request" : free ? "Renew with nothing to pay" : asFull ? `Accept ${pkr(amount)} as the full fee` : isShort ? `Record ${pkr(amount)} as part payment` : `Record ${pkr(amount)}`;
  const credit = m.credit === 0 ? null : m.credit > 0 ? `${pkr(m.credit)} already paid towards the next fee, so ${pkr(due)} is left.` : `Owes ${pkr(-m.credit)} from before, so ${pkr(due)} is needed in all.`;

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
  return {
    m, boss, due, amount, free, r, tooMuch, isShort, asFull, already, needsRef, missing, button, credit, busy, error, submit,
    /** What stands in the amount box: the fee that is due until something is typed. */
    shown: typed ?? (due ? String(due) : ""), setAmount: (v: string) => setTyped(digitsOnly(v).slice(0, 8)),
    method, setMethod, ref, setRef, short, setShort, reason, setReason,
  };
}
export type PaymentForm = ReturnType<typeof usePaymentForm>;
