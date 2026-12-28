import { addDays, addMonths, dayOf, diffDays } from "./dates";

/**
 * What a payment does to a membership. Used by the server when it records the payment
 * and by the screens to preview it, so the two can't disagree.
 *
 * - Money adds up: a part payment is kept as credit and the date moves only when a full fee is in.
 * - Extra money becomes more cycles, and any remainder stays as credit.
 * - A lapsed member (over 30 days late) starts again from today. Everyone else keeps their own day.
 */
export interface RenewalInput {
  amount: number;
  price: number;
  months: number;
  credit: number;
  dueDate: string;
  anchorDay: number;
  lapsed: boolean;
  today: string;
  /** Owner or manager accepts less than the fee as a full payment. */
  acceptShort?: boolean;
}
export interface RenewalResult {
  cycles: number;
  periodFrom: string;
  periodTo: string;
  anchorDay: number;
  creditAfter: number;
  discount: number;
  /** Still missing before the date moves, 0 when renewed. */
  short: number;
}

export function computeRenewal(i: RenewalInput): RenewalResult {
  const have = i.credit + i.amount;
  // A free plan renews once per receipt, as long as nothing is owed from before.
  let cycles = i.price <= 0 ? (have >= 0 ? 1 : 0) : Math.max(0, Math.floor(have / i.price));
  let creditAfter = i.price <= 0 ? have : have - cycles * i.price;
  let discount = 0;
  if (cycles === 0 && i.acceptShort) {
    cycles = 1;
    discount = i.price - have;
    creditAfter = 0;
  }
  const restart = i.lapsed && cycles > 0;
  const periodFrom = restart ? i.today : i.dueDate;
  const anchorDay = restart ? dayOf(i.today) : i.anchorDay;
  return {
    cycles,
    periodFrom,
    periodTo: cycles ? addMonths(periodFrom, i.months * cycles, anchorDay) : periodFrom,
    anchorDay,
    creditAfter,
    discount,
    short: cycles ? 0 : i.price - have,
  };
}

/** The longest a single payment may renew for. More than this is almost always a typing mistake. */
export const MAX_MONTHS = 60;
/** What a member has to pay for their date to move: the fee, less part payments, plus anything owed. */
export const amountDue = (m: { price: number; credit: number }) => Math.max(0, m.price - m.credit);

/** One renewing payment in a member's history, with the dates as they were when it was recorded. */
export interface PastPayment {
  id: string; receiptNo: number; prevDue: string; prevAnchor: number; periodFrom: string; periodTo: string;
  /** Set once reversed: the last receipt before that moment, the order of reversals, and the due date before and after it. */
  reversal: { after: number; n: number; from: string; to: string } | null;
}
/**
 * The due date and day once a payment is taken back, worked out by playing the member's history again without it.
 *
 * - The other payments keep their months. Freezes, extensions and date changes in between are the gaps
 *   between one payment's end and the next one's start, and are kept as the same number of days.
 * - A payment that started a lapsed member again from its own day still does.
 * - If the reversed payment was the one that started them again, the next payment takes over that start.
 * So the result only depends on which payments are reversed, not on the order they were reversed in.
 */
export function replayWithout(history: PastPayment[], reversing: string | null, now: { dueDate: string; anchorDay: number }): { dueDate: string; anchorDay: number } {
  if (!history.length) return { dueDate: now.dueDate, anchorDay: now.anchorDay };
  type Step = { at: [number, number]; from: string; to: string; pay?: PastPayment; undo?: string };
  const steps: Step[] = history.flatMap((p) => [
    { at: [p.receiptNo, 0], from: p.prevDue, to: p.periodTo, pay: p } as Step,
    ...(p.reversal ? [{ at: [p.reversal.after, p.reversal.n], from: p.reversal.from, to: p.reversal.to, undo: p.id } as Step] : []),
  ]).sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  const month = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));

  let due = steps[0].from, day = steps[0].pay!.prevAnchor, last = steps[0].from;
  let start: { by: string; day: string } | null = null; // a fresh start whose payment is gone
  const shift = (to: string) => {
    const days = diffDays(to, last);
    if (!days) return;
    due = addDays(due, days);
    day = dayOf(due);
    if (start) start.day = addDays(start.day, days);
  };
  for (const s of steps) {
    shift(s.from);
    if (s.undo && start?.by === s.undo) start = null;
    if (s.pay) {
      const p = s.pay, fresh = p.periodFrom !== p.prevDue;
      if (p.reversal || p.id === reversing) { if (fresh) start = { by: p.id, day: p.periodFrom }; }
      else {
        if (fresh || start) { due = fresh ? p.periodFrom : start!.day; day = dayOf(due); start = null; }
        due = addMonths(due, month(p.periodTo) - month(p.periodFrom), day);
      }
    }
    last = s.to;
  }
  shift(now.dueDate);
  return { dueDate: due, anchorDay: day };
}

/** Transaction IDs are compared in capitals, letters and digits only: "tx-12 ab" and "TX12AB" are the same transfer. */
export const normaliseRef = (ref: string | null | undefined) => latinDigits(ref ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;

/** Urdu and Arabic keyboards type their own digits: ۰۳۰۰ becomes 0300. */
export const latinDigits = (s: string) => s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15));
