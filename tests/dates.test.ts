import { describe, expect, it } from "vitest";
import { addDays, addMonths, diffDays, isIsoDate, timeIn, todayIn, zonedInstant } from "../src/lib/dates";
import { computeRenewal, normaliseRef } from "../src/lib/renewal";

describe("dates", () => {
  it("keeps the member's own day through short months", () => {
    let d = "2026-01-31";
    const seen = [];
    for (let i = 0; i < 4; i++) seen.push((d = addMonths(d, 1, 31)));
    expect(seen).toEqual(["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
    expect(addMonths("2028-01-31", 1, 31)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1, 31)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });
  it("counts days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(diffDays("2027-01-01", "2026-12-22")).toBe(10);
    expect(isIsoDate("2026-02-30")).toBe(false);
  });
  it("uses the gym's time zone, not the server's", () => {
    const at = new Date("2026-12-22T20:30:00Z"); // half past one the next morning in Karachi
    expect(todayIn("Asia/Karachi", at)).toBe("2026-12-23");
    expect(timeIn("Asia/Karachi", at)).toBe("01:30");
    expect(zonedInstant("2026-12-22", "10:00", "Asia/Karachi").toISOString()).toBe("2026-12-22T05:00:00.000Z");
  });
});

describe("what a payment does", () => {
  const base = { price: 5000, months: 1, credit: 0, dueDate: "2026-12-20", anchorDay: 20, lapsed: false, today: "2026-12-22" };
  it("renews on a full fee and keeps the member's day", () => expect(computeRenewal({ ...base, amount: 5000 })).toMatchObject({ cycles: 1, periodTo: "2027-01-20", creditAfter: 0, short: 0 }));
  it("keeps a short payment as credit and doesn't renew", () => expect(computeRenewal({ ...base, amount: 3000 })).toMatchObject({ cycles: 0, periodTo: "2026-12-20", creditAfter: 3000, short: 2000 }));
  it("renews when the rest arrives", () => expect(computeRenewal({ ...base, credit: 3000, amount: 2000 })).toMatchObject({ cycles: 1, creditAfter: 0 }));
  it("turns extra into months and keeps the remainder", () => expect(computeRenewal({ ...base, amount: 11000 })).toMatchObject({ cycles: 2, periodTo: "2027-02-20", creditAfter: 1000 }));
  it("starts a lapsed member again from today", () => expect(computeRenewal({ ...base, dueDate: "2026-10-01", anchorDay: 1, lapsed: true, amount: 5000 })).toMatchObject({ periodFrom: "2026-12-22", periodTo: "2027-01-22", anchorDay: 22 }));
  it("records what was let off when a short payment is accepted", () => expect(computeRenewal({ ...base, amount: 4000, acceptShort: true })).toMatchObject({ cycles: 1, discount: 1000, creditAfter: 0 }));
  it("collects money owed first", () => expect(computeRenewal({ ...base, credit: -2000, amount: 5000 })).toMatchObject({ cycles: 0, creditAfter: 3000, short: 2000 }));
  it("compares transaction IDs without spaces, dashes or case", () => { expect(normaliseRef(" tx-12 ab")).toBe("TX12AB"); expect(normaliseRef("--")).toBeNull(); });
});
