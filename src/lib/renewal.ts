import { addMonths, dayOf } from "./dates";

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
  let cycles = i.price <= 0 ? 1 : Math.max(0, Math.floor(have / i.price));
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

/** Transaction IDs are compared in capitals, letters and digits only: "tx-12 ab" and "TX12AB" are the same transfer. */
export const normaliseRef = (ref: string | null | undefined) => (ref ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
