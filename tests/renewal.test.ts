import { describe, expect, it } from "vitest";
import { addDays, dayOf, diffDays } from "../src/lib/dates";
import { amountDue, computeRenewal, normaliseRef, replayWithout, type PastPayment } from "../src/lib/renewal";

/** A member's dates with the same rules the server uses, without a database. */
class Sim {
  history: (PastPayment)[] = [];
  receipt = 0;
  constructor(public dueDate: string, public anchorDay = dayOf(dueDate), public today = dueDate) {}
  pay(cycles = 1, months = 1) {
    const lapsed = diffDays(this.dueDate, this.today) < -30;
    const r = computeRenewal({ amount: cycles * 5000, price: 5000, months, credit: 0, dueDate: this.dueDate, anchorDay: this.anchorDay, lapsed, today: this.today });
    const p: PastPayment = { id: `p${++this.receipt}`, receiptNo: this.receipt, prevDue: this.dueDate, prevAnchor: this.anchorDay, periodFrom: r.periodFrom, periodTo: r.periodTo, reversal: null };
    this.history.push(p);
    this.dueDate = r.periodTo; this.anchorDay = r.anchorDay;
    return p.id;
  }
  shift(days: number) { this.dueDate = addDays(this.dueDate, days); this.anchorDay = dayOf(this.dueDate); }
  reverse(id: string) {
    const back = replayWithout(this.history, id, this);
    this.history.find((p) => p.id === id)!.reversal = { after: this.receipt, n: this.history.filter((p) => p.reversal).length + 1, from: this.dueDate, to: back.dueDate };
    this.dueDate = back.dueDate; this.anchorDay = back.anchorDay;
  }
  get state() { return [this.dueDate, this.anchorDay]; }
}

describe("reversing payments", () => {
  it("puts the 31st back, whichever payment goes first", () => {
    for (const order of [[0, 1], [1, 0]]) {
      const s = new Sim("2026-01-31");
      const ids = [s.pay(), s.pay()];
      expect(s.state).toEqual(["2026-03-31", 31]);
      s.reverse(ids[order[0]]);
      expect(s.state).toEqual(["2026-02-28", 31]);
      s.reverse(ids[order[1]]);
      expect(s.state).toEqual(["2026-01-31", 31]);
    }
  });
  it("keeps the exact days of a freeze that came after", () => {
    const s = new Sim("2026-01-20");
    const p = s.pay();
    s.shift(10); // 20 Feb → 2 Mar
    expect(s.dueDate).toBe("2026-03-02");
    s.reverse(p);
    expect(s.state).toEqual(["2026-01-30", 30]);
  });
  it("leaves the date alone when the member lapsed and started again since", () => {
    const s = new Sim("2026-01-01");
    const p = s.pay();
    s.today = "2026-04-10";
    s.pay();
    expect(s.dueDate).toBe("2026-05-10");
    s.reverse(p);
    expect(s.state).toEqual(["2026-05-10", 10]);
  });
  it("hands a fresh start to the next payment when the first of two was a mistake", () => {
    const s = new Sim("2026-10-01");
    s.today = "2026-12-22";
    const twice = s.pay();
    s.pay();
    expect(s.dueDate).toBe("2027-02-22");
    s.reverse(twice);
    expect(s.state).toEqual(["2027-01-22", 22]);
  });
  it("goes back to the old date when the only payment of a lapsed member is reversed", () => {
    const s = new Sim("2026-10-01");
    s.today = "2026-12-22";
    s.reverse(s.pay());
    expect(s.state).toEqual(["2026-10-01", 1]);
  });
  it("holds for 3,000 random histories: undoing the last step is exact, and the order of reversals doesn't matter", () => {
    let seed = 42;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
    for (let run = 0; run < 3000; run++) {
      const first = addDays("2026-01-01", rnd(365));
      const s = new Sim(first), ids: string[] = [];
      let moved = 0;
      for (let i = 0; i < 6; i++) {
        s.today = addDays(s.today, rnd(45));
        const what = rnd(5);
        if (what === 0) { const d = rnd(30) + 1; s.shift(d); moved += d; }
        else if (what === 1 && ids.length) {
          const before = s.state, p = s.pay(1 + rnd(2), 1 + rnd(3));
          s.reverse(p);
          expect(s.state).toEqual(before);
        } else ids.push(s.pay(1 + rnd(2), 1 + rnd(3)));
        expect(Object.values(replayWithout(s.history, null, s))).toEqual(s.state); // nothing reversed: nothing changes
      }
      if (!ids.length) continue;
      const a = structuredClone(s.history), end = { d: s.dueDate, k: s.anchorDay };
      const run2 = (list: string[]) => { s.history = structuredClone(a); s.dueDate = end.d; s.anchorDay = end.k; list.forEach((x) => s.reverse(x)); return s.state; };
      const some = ids.filter(() => rnd(2));
      expect(run2(some)).toEqual(run2([...some].reverse()));
      expect(run2(ids)[0]).toBe(addDays(first, moved)); // all gone: the first date, plus the freezes
    }
  });
});

describe("what is due", () => {
  const base = { price: 5000, months: 1, credit: 0, dueDate: "2026-12-20", anchorDay: 20, lapsed: false, today: "2026-12-22" };
  it("counts part payments and money owed", () => { expect(amountDue({ price: 5000, credit: 3000 })).toBe(2000); expect(amountDue({ price: 5000, credit: -2000 })).toBe(7000); expect(amountDue({ price: 0, credit: 0 })).toBe(0); });
  it("renews a free plan, but not while money is owed", () => {
    expect(computeRenewal({ ...base, price: 0, amount: 0 })).toMatchObject({ cycles: 1, creditAfter: 0, short: 0 });
    expect(computeRenewal({ ...base, price: 0, credit: -2000, amount: 500 })).toMatchObject({ cycles: 0, creditAfter: -1500, short: 1500, periodTo: "2026-12-20" });
  });
  it("reads transaction IDs typed with Urdu digits", () => expect(normaliseRef("۱۲۳-٤٥٦")).toBe("123456"));
});
