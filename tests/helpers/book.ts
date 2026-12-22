/**
 * A gym's books kept by hand: what a careful person with a notebook would say about every member, every day.
 * It is written from docs/ and the wording on the screens and shares no code with src/, so the app can be checked against it.
 */
const DAY = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const plus = (d: string, days: number) => new Date(utc(d) + days * DAY).toISOString().slice(0, 10);
export const gap = (a: string, b: string) => (utc(a) - utc(b)) / DAY;
/** The same day of the month some months on. A month that is too short ends on its own last day. */
export function later(d: string, months: number, day: number) {
  const [y, m] = [Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1 + months];
  let k = day;
  while (new Date(Date.UTC(y, m, k)).getUTCMonth() !== ((m % 12) + 12) % 12) k--;
  return new Date(Date.UTC(y, m, k)).toISOString().slice(0, 10);
}
/** The calendar day in Pakistan (always five hours ahead, no summer time). */
export const localDay = (at: number) => new Date(at + 5 * 3_600_000).toISOString().slice(0, 10);
export const moment = (day: string, time: string) => Date.parse(`${day}T${time.length === 5 ? `${time}:00` : time}+05:00`);

export type Method = "cash" | "raast" | "wallet" | "bank" | "card";
export interface Paid { no: number; id: string; who: Person; amount: number; method: Method; at: number; entered: number; by: string; reversed: number | null; before: { due: string; day: number; credit: number }; moved: number; renewed: boolean; told: boolean }
export interface Person {
  id: string; code: number; name: string; phone: string | null; agreed: boolean; plan: string; own: number | null; due: string; day: number; credit: number;
  frozen: [string, string] | null; pass: number; left: boolean; finger: boolean; visits: number[];
  /** How this person behaves: pays so many days after the due date (null: only when the story says so), how, and at whose desk. */
  late: number | null; how: Method; desk: number; half: boolean; restOn: string | null; link: string | null;
}
export type Status = "active" | "due_soon" | "due_today" | "overdue" | "lapsed" | "frozen" | "archived";

export class Book {
  plans = new Map<string, { price: number; months: number }>();
  people: Person[] = [];
  paid: Paid[] = [];
  turned: number[] = []; // moments somebody was stopped
  grace = 3;
  remind = { before: 3, after: 2 };
  /** While GymDost has stopped the gym, and for 7 days after, the door judges by the day it stopped. */
  hold: { from: string; until: string | null } | null = null;
  reminded = new Set<string>();

  add(p: Partial<Person> & Pick<Person, "id" | "code" | "name" | "plan" | "due">): Person {
    const x: Person = { phone: null, agreed: false, own: null, day: Number(p.due.slice(8)), credit: 0, frozen: null, pass: 0, left: false, finger: false, visits: [], late: null, how: "cash", desk: 0, half: false, restOn: null, link: null, ...p };
    this.people.push(x);
    return x;
  }
  find = (name: string) => { const p = this.people.find((x) => x.name === name); if (!p) throw new Error(`nobody called ${name}`); return p; };
  fee = (p: Person) => p.own ?? this.plans.get(p.plan)!.price;
  owes = (p: Person) => Math.max(0, this.fee(p) - p.credit);

  status(p: Person, today: string): Status {
    if (p.left) return "archived";
    if (p.frozen && p.frozen[0] <= today && today <= p.frozen[1]) return "frozen";
    const d = gap(p.due, today);
    return d < -30 ? "lapsed" : d < 0 ? "overdue" : d === 0 ? "due_today" : d <= 7 ? "due_soon" : "active";
  }
  /** Whether the door opens at this moment. */
  open(p: Person, at: number) {
    const today = localDay(at);
    if (p.left) return false;
    if (p.pass > at) return true;
    if (this.status(p, today) === "frozen") return false;
    const held = this.hold && this.hold.from < today && (!this.hold.until || today <= this.hold.until);
    return gap(held ? this.hold!.from : today, p.due) <= this.grace;
  }

  pay(p: Person, o: { no: number; id: string; amount: number; method: Method; at: number; entered?: number; by: string; asFull?: boolean }): Paid {
    const entered = o.entered ?? o.at, today = localDay(entered), before = { due: p.due, day: p.day, credit: p.credit };
    const fee = this.fee(p), months = this.plans.get(p.plan)!.months;
    let have = p.credit + o.amount, times = 0;
    if (fee === 0) times = 1; else while (have >= fee) { have -= fee; times++; }
    if (!times && o.asFull) { times = 1; have = 0; }
    if (times) {
      if (this.status(p, today) === "lapsed") { p.due = today; p.day = Number(today.slice(8)); }
      p.due = later(p.due, months * times, p.day);
    }
    p.credit = have;
    const x: Paid = { no: o.no, id: o.id, who: p, amount: o.amount, method: o.method, at: o.at, entered, by: o.by, reversed: null, before, moved: 0, renewed: times > 0, told: o.amount === 0 || !p.phone || !p.agreed };
    this.paid.push(x);
    return x;
  }
  /** Only for a member's latest payment. Days given or frozen since then stay given. */
  reverse(x: Paid, at: number) {
    const p = x.who;
    p.due = plus(x.before.due, x.moved); p.day = x.moved ? Number(p.due.slice(8)) : x.before.day; p.credit = x.before.credit; x.reversed = at;
  }
  shift(p: Person, days: number) { p.due = plus(p.due, days); p.day = Number(p.due.slice(8)); const last = this.paid.filter((x) => x.who === p).at(-1); if (last) last.moved += days; }
  freeze(p: Person, today: string, days: number) { this.shift(p, days); p.frozen = [today, plus(today, days - 1)]; p.pass = 0; }
  thaw(p: Person, today: string) { const unused = gap(p.frozen![1], today) + 1; this.shift(p, -unused); p.frozen = null; }

  /** Who should find a reminder on the list this morning. Each is prepared once per due date. */
  morning(today: string) {
    const out: { p: Person; kind: "before" | "today" | "overdue" }[] = [];
    for (const p of this.people) {
      if (!p.phone || !p.agreed || this.owes(p) === 0 || ["archived", "frozen", "lapsed"].includes(this.status(p, today))) continue;
      const d = gap(p.due, today), kind = d === this.remind.before ? "before" : d === 0 ? "today" : d === -this.remind.after ? "overdue" : null;
      if (!kind || this.reminded.has(`${p.id} ${kind} ${p.due}`)) continue;
      this.reminded.add(`${p.id} ${kind} ${p.due}`);
      out.push({ p, kind });
    }
    return out;
  }

  /** What members still have to pay by the last day of this month. */
  outstanding(today: string) {
    const month = today.slice(0, 7);
    let amount = 0, people = 0;
    for (const p of this.people) {
      if (["archived", "lapsed", "frozen"].includes(this.status(p, today))) continue;
      let n = 0;
      for (let d = p.due; d.slice(0, 7) <= month; d = later(p.due, this.plans.get(p.plan)!.months * n, p.day)) n++;
      const owed = Math.max(0, n * this.fee(p) - p.credit);
      if (owed) { amount += owed; people++; }
    }
    return { amount, people };
  }
  count = (today: string, ...s: Status[]) => this.people.filter((p) => s.includes(this.status(p, today))).length;
  good = (keep: (x: Paid) => boolean = () => true) => this.paid.filter((x) => x.reversed === null && keep(x));
}
export const total = (l: Paid[]) => l.reduce((a, x) => a + x.amount, 0);
