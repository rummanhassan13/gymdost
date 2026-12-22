import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withGym } from "../src/server/db";
import { recordPayment } from "../src/server/services/payments";
import { type Client, newGym, setClock, sql, type TestGym } from "./helpers/client";

let gym: TestGym, other: TestGym, owner: Client, manager: Client, desk: Client, trainer: Client, code = 5000;
type M = { dueDate?: string; anchor?: number; price?: number | null; credit?: number; name?: string; optIn?: boolean; planId?: string };
/** Puts a member straight into the database, so these tests don't depend on the member screens. */
async function member(o: M = {}, g = gym) {
  const due = o.dueDate ?? "2026-12-20";
  const [m] = await sql()`insert into gymdost.members (gym_id, code, name, phone, plan_id, custom_price, join_date, due_date, anchor_day, credit, opt_in)
    values (${g.gymId}, ${++code}, ${o.name ?? `Member ${code}`}, '+923000000001', ${o.planId ?? g.planId}, ${o.price ?? null}, '2026-01-01', ${due}, ${o.anchor ?? Number(due.slice(8))}, ${o.credit ?? 0}, ${o.optIn ?? true}) returning id`;
  return m.id as string;
}
const state = async (id: string) => (await sql()`select due_date::text as due, anchor_day as day, credit from gymdost.members where id = ${id}`)[0] as { due: string; day: number; credit: number };
const pay = (c: Client, memberId: string, amount: number, extra: object = {}) => c.post("/api/payments", { memberId, amount, method: "cash", ...extra });
const reverse = (id: string, c = owner) => c.post(`/api/payments/${id}/reverse`, { reason: "Entered twice" });
/** Changes a member the way the member screens do. */
const edit = (id: string, set: string) => sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx.unsafe(`update members set ${set} where id = '${id}'`); });
const count = async (id: string) => (await sql()`select count(*)::int as n from gymdost.payments where member_id = ${id}`)[0].n;

beforeAll(async () => {
  gym = await newGym("Money Gym"); other = await newGym("Other Gym");
  owner = gym.owner; manager = await gym.staff("manager"); desk = await gym.staff("receptionist", "Desk One"); trainer = await gym.staff("trainer");
});
beforeEach(() => setClock("2026-12-22T10:00:00Z"));
afterAll(() => setClock(null));

describe("recording", () => {
  it("renews on the full fee, keeps the day, gives a receipt number and prepares the WhatsApp receipt", async () => {
    const m = await member({ dueDate: "2026-12-31" });
    const r = await pay(desk, m, 5000);
    expect(r.data).toMatchObject({ renewed: true, dueDate: "2027-01-31", short: 0, creditAfter: 0 });
    expect(r.data.messageId).toBeTruthy();
    await setClock("2027-01-31T10:00:00Z"); expect((await pay(desk, m, 5000)).data.dueDate).toBe("2027-02-28");
    await setClock("2027-02-28T10:00:00Z"); expect((await pay(desk, m, 5000)).data.dueDate).toBe("2027-03-31");
    const [line] = await sql()`select actor, detail from gymdost.audit where entity_id = ${r.data.paymentId}`;
    expect(line.actor).toBe("Desk One"); expect(line.detail).toContain("PKR 5,000");
  });
  it("never renews on a short payment, and renews when the rest comes", async () => {
    const m = await member();
    expect((await pay(desk, m, 3000)).data).toMatchObject({ renewed: false, dueDate: "2026-12-20", short: 2000, creditAfter: 3000 });
    expect(await state(m)).toEqual({ due: "2026-12-20", day: 20, credit: 3000 });
    expect((await pay(desk, m, 1999)).data).toMatchObject({ renewed: false, short: 1 });
    expect((await pay(desk, m, 1)).data).toMatchObject({ renewed: true, dueDate: "2027-01-20", creditAfter: 0 });
  });
  it("turns extra money into months, keeps the rest, and stops an extra zero", async () => {
    const m = await member();
    expect((await pay(desk, m, 11000)).data).toMatchObject({ dueDate: "2027-02-20", creditAfter: 1000 });
    const slip = await pay(desk, await member({ price: 500 }), 500000);
    expect(slip.error?.code).toBe("too_much");
  });
  it("collects what was owed first", async () => {
    const m = await member({ credit: -2000 });
    expect((await pay(desk, m, 5000)).data).toMatchObject({ renewed: false, short: 2000, creditAfter: 3000 });
    expect((await pay(desk, m, 2000)).data).toMatchObject({ renewed: true, creditAfter: 0 });
  });
  it("uses the member's own price", async () => {
    const m = await member({ price: 3500 });
    expect((await pay(desk, m, 3500)).data).toMatchObject({ renewed: true, creditAfter: 0 });
    expect((await sql()`select price from gymdost.payments where member_id = ${m}`)[0].price).toBe(3500);
  });
  it("renews a free member with a receipt for PKR 0, and nobody else", async () => {
    const free = await member({ price: 0 });
    expect((await pay(desk, free, 0)).data).toMatchObject({ renewed: true, dueDate: "2027-01-20", creditAfter: 0, messageId: null });
    const m = await member();
    expect((await pay(desk, m, 0)).error?.code).toBe("bad_amount");
    expect((await pay(owner, m, 0, { acceptShort: true, acceptReason: "a gift" })).error?.code).toBe("bad_amount");
    expect((await pay(desk, await member({ credit: 5000 }), 0)).data).toMatchObject({ renewed: true, creditAfter: 0 }); // credit already covers it
    expect((await pay(desk, await member({ price: 0, credit: -500 }), 0)).error?.code).toBe("bad_amount");
  });
  it("starts a lapsed member again from today; 30 days late is not lapsed yet", async () => {
    expect((await pay(desk, await member({ dueDate: "2026-11-21" }), 5000)).data.dueDate).toBe("2027-01-22");
    expect((await pay(desk, await member({ dueDate: "2026-11-22" }), 5000)).data.dueDate).toBe("2026-12-22");
  });
  it("uses the gym's date just after midnight, not the server's", async () => {
    await setClock("2026-12-22T19:30:00Z"); // 00:30 on the 23rd in Karachi
    expect((await pay(desk, await member({ dueDate: "2026-10-01" }), 5000)).data.dueDate).toBe("2027-01-23");
  });
  it("refuses bad amounts, missing transaction IDs, members who left and members of another gym", async () => {
    const m = await member();
    for (const a of [-5, 1.5, 20_000_000, "5000", null]) expect((await owner.post("/api/payments", { memberId: m, amount: a, method: "cash" })).status, String(a)).toBeGreaterThanOrEqual(400);
    expect((await pay(desk, m, 5000, { method: "raast" })).error?.code).toBe("ref_needed");
    expect((await pay(desk, m, 5000, { method: "bank", ref: " -- " })).error?.code).toBe("ref_needed");
    const gone = await member(); await edit(gone, "archived_at = now()");
    expect((await pay(owner, gone, 5000)).error?.code).toBe("archived");
    expect((await pay(owner, await member({}, other), 5000)).status).toBe(404);
    expect((await pay(trainer, m, 5000)).status).toBe(403);
    expect(await count(m)).toBe(0);
  });
});

describe("accepting less than the fee", () => {
  it("is for the owner and manager, with a reason, and records what was let off", async () => {
    const m = await member();
    expect((await pay(desk, m, 4000, { acceptShort: true, acceptReason: "He is a regular" })).status).toBe(403);
    expect((await pay(manager, m, 4000, { acceptShort: true })).error?.code).toBe("reason");
    const r = await pay(manager, m, 4000, { acceptShort: true, acceptReason: "Student" });
    expect(r.data).toMatchObject({ renewed: true, dueDate: "2027-01-20", creditAfter: 0 });
    const [p] = await sql()`select discount from gymdost.payments where id = ${r.data.paymentId}`;
    expect(p.discount).toBe(1000);
    expect((await sql()`select detail from gymdost.audit where entity_id = ${r.data.paymentId}`)[0].detail).toContain("accepted PKR 1,000 short: Student");
    await reverse(r.data.paymentId);
    expect(await state(m)).toEqual({ due: "2026-12-20", day: 20, credit: 0 });
  });
});

describe("the same money twice", () => {
  it("refuses a repeated transaction ID, however it is typed, for anyone in the gym", async () => {
    const a = await member({ name: "Bilal" }), b = await member();
    expect((await pay(desk, a, 5000, { method: "raast", ref: "tx-99 81a" })).status).toBe(200);
    for (const ref of ["TX9981A", " tx 99-81A "]) for (const [m, method] of [[a, "raast"], [b, "bank"], [b, "card"]] as const) {
      const r = await pay(desk, m, 5000, { method, ref });
      expect(r.status).toBe(409); expect(r.error?.message).toContain("Bilal");
    }
    expect(await count(b)).toBe(0);
    expect((await pay(other.owner, await member({}, other), 5000, { method: "raast", ref: "TX9981A" })).status).toBe(200); // another gym's business
  });
  it("lets one of ten people recording the same transfer at once through", async () => {
    const ms = await Promise.all(Array.from({ length: 10 }, () => member()));
    const rs = await Promise.all(ms.map((m, i) => pay([owner, manager, desk][i % 3], m, 5000, { method: "wallet", ref: "RACE-1" })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(rs.filter((r) => r.error?.code === "duplicate_ref")).toHaveLength(9);
  });
  it("allows the ID again once the first use is reversed", async () => {
    const wrong = await member(), right = await member();
    const r = await pay(desk, wrong, 5000, { method: "raast", ref: "MOVE-1" });
    await reverse(r.data.paymentId);
    expect((await pay(desk, right, 5000, { method: "raast", ref: "MOVE-1" })).status).toBe(200);
  });
  it("records a double tap or a retry once and gives the same answer", async () => {
    const m = await member(), idempotencyKey = randomUUID();
    const rs = await Promise.all(Array.from({ length: 6 }, () => pay(desk, m, 5000, { idempotencyKey })));
    expect(rs.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(new Set(rs.map((r) => r.data.paymentId)).size).toBe(1);
    expect(rs.filter((r) => !r.data.repeated)).toHaveLength(1);
    const { repeated: _r, ...first } = rs.find((r) => !r.data.repeated)!.data;
    expect(rs.find((r) => r.data.repeated)!.data).toMatchObject(first);
    expect(await count(m)).toBe(1);
    expect((await state(m)).due).toBe("2027-01-20");
    // Changed after the reply was lost: say so instead of recording it again
    expect((await pay(desk, m, 6000, { idempotencyKey })).error).toMatchObject({ code: "already_recorded" });
    expect((await pay(desk, await member(), 5000, { idempotencyKey })).error?.code).toBe("already_recorded");
    expect((await pay(other.owner, await member({}, other), 5000, { idempotencyKey })).data.repeated).toBeUndefined();
  });
  it("retries a transfer with the same key without calling it a duplicate", async () => {
    const m = await member(), idempotencyKey = randomUUID(), body = { method: "raast", ref: "RETRY-7", idempotencyKey };
    const a = await pay(desk, m, 5000, body), b = await pay(desk, m, 5000, body);
    expect(b.status).toBe(200); expect(b.data.receiptNo).toBe(a.data.receiptNo);
  });
  it("adds up two different payments for one member at the same moment, and numbers receipts without gaps or repeats", async () => {
    const m = await member();
    const [{ value: before }] = await sql()`select value from gymdost.counters where gym_id = ${gym.gymId} and kind = 'receipt'`;
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => pay([owner, desk][i % 2], m, 2500)));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(await state(m)).toEqual({ due: "2027-04-20", day: 20, credit: 0 });
    expect(rs.map((r) => r.data.receiptNo).sort((a, b) => a - b)).toEqual(Array.from({ length: 8 }, (_, i) => before + 1 + i));
  });
  it("numbers receipts per gym", async () => {
    const g = await newGym("Fresh Gym");
    expect((await pay(g.owner, await member({}, g), 5000)).data.receiptNo).toBe(1);
  });
});

describe("reversing", () => {
  it("is only for the owner, once, with a reason, in their own gym", async () => {
    const m = await member();
    const { data } = await pay(desk, m, 5000);
    for (const c of [manager, desk, trainer]) expect((await reverse(data.paymentId, c)).status).toBe(403);
    expect((await reverse(data.paymentId, other.owner)).status).toBe(404);
    expect((await owner.post(`/api/payments/${data.paymentId}/reverse`, { reason: " " })).error?.code).toBe("reason");
    const twice = await Promise.all([reverse(data.paymentId), reverse(data.paymentId)]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await state(m)).toEqual({ due: "2026-12-20", day: 20, credit: 0 });
    const [p] = await sql()`select status, reverse_reason, amount from gymdost.payments where id = ${data.paymentId}`;
    expect(p).toMatchObject({ status: "reversed", reverse_reason: "Entered twice", amount: 5000 });
    await expect(sql()`delete from gymdost.payments where id = ${data.paymentId}`).rejects.toThrow(/cannot be deleted/);
    await expect(sql()`update gymdost.payments set amount = 1 where member_id = ${m}`).rejects.toThrow();
  });
  it("an older one takes off its own month; the 31st survives in either order", async () => {
    for (const order of [[0, 1], [1, 0]]) {
      await setClock("2027-01-30T10:00:00Z");
      const m = await member({ dueDate: "2027-01-31" });
      const ps = [(await pay(desk, m, 5000)).data, (await pay(desk, m, 5000)).data];
      expect((await state(m)).due).toBe("2027-03-31");
      await reverse(ps[order[0]].paymentId);
      expect(await state(m)).toEqual({ due: "2027-02-28", day: 31, credit: 0 });
      await reverse(ps[order[1]].paymentId);
      expect(await state(m)).toEqual({ due: "2027-01-31", day: 31, credit: 0 });
    }
  });
  it("a part payment that a later payment used becomes money owed; reversing both clears it", async () => {
    const m = await member();
    const a = (await pay(desk, m, 3000)).data, b = (await pay(desk, m, 2000)).data;
    await reverse(a.paymentId);
    expect(await state(m)).toEqual({ due: "2027-01-20", day: 20, credit: -3000 });
    await reverse(b.paymentId);
    expect(await state(m)).toEqual({ due: "2026-12-20", day: 20, credit: 0 });
  });
  it("an overpayment gives back all its months and its credit", async () => {
    const m = await member({ credit: 500 });
    await reverse((await pay(desk, m, 11000)).data.paymentId);
    expect(await state(m)).toEqual({ due: "2026-12-20", day: 20, credit: 500 });
  });
  it("a payment before a freeze keeps the freeze's days", async () => {
    const m = await member({ dueDate: "2027-01-20" });
    const { data } = await pay(desk, m, 5000); // → 20 Feb
    await edit(m, "due_date = '2027-03-02', anchor_day = 2, frozen_from = '2026-12-22', frozen_until = '2026-12-31'"); // 10 days
    await reverse(data.paymentId);
    expect(await state(m)).toEqual({ due: "2027-01-30", day: 30, credit: 0 });
  });
  it("the fresh start of a lapsed member goes back to the old date", async () => {
    const m = await member({ dueDate: "2026-10-05" });
    await reverse((await pay(desk, m, 5000)).data.paymentId);
    expect(await state(m)).toEqual({ due: "2026-10-05", day: 5, credit: 0 });
  });
  it("still works for a member who has left", async () => {
    const m = await member();
    const { data } = await pay(desk, m, 5000);
    await edit(m, "archived_at = now()");
    expect((await reverse(data.paymentId)).status).toBe(200);
    expect((await state(m)).due).toBe("2026-12-20");
  });
  it("a reversal and a new payment at the same moment end the same as one after the other", async () => {
    for (let i = 0; i < 5; i++) {
      const m = await member();
      const { data } = await pay(desk, m, 5000);
      await Promise.all([reverse(data.paymentId), pay(desk, m, 5000)]);
      expect(await state(m)).toEqual({ due: "2027-01-20", day: 20, credit: 0 });
    }
  });
});

describe("called by the screenshot inbox and by approvals", () => {
  it("keeps the receipt's own time, never a future one, and the name of whoever took the money", async () => {
    await setClock(null);
    const [{ user_id: ownerId }] = await sql()`select user_id from gymdost.staff where gym_id = ${gym.gymId} and role = 'owner'`;
    const [{ user_id: deskId }] = await sql()`select user_id from gymdost.staff where gym_id = ${gym.gymId} and role = 'receptionist'`;
    const run = (p: object) => withGym({ userId: ownerId, gymId: gym.gymId }, (tx) => recordPayment({ tx, gymId: gym.gymId, userId: ownerId, actor: "Boss", role: "owner", today: new Date().toISOString().slice(0, 10) }, { amount: 5000, method: "raast", source: "inbox", ...p } as any));
    const past = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const a = await run({ memberId: await member(), ref: "INBOX-1", paidAt: past });
    const b = await run({ memberId: await member(), ref: "INBOX-2", paidAt: "2099-01-01T00:00:00Z" });
    const c = await run({ memberId: await member(), method: "cash", source: "desk", amount: 4000, acceptShort: true, acceptReason: "ok", takenBy: { userId: deskId, name: "Desk One" } });
    const row = async (id: string) => (await sql()`select paid_at, recorded_by, recorded_name from gymdost.payments where id = ${id}`)[0];
    expect((await row(a.paymentId)).paid_at.toISOString()).toBe(past);
    expect((await row(b.paymentId)).paid_at.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(await row(c.paymentId)).toMatchObject({ recorded_by: deskId, recorded_name: "Desk One" });
    expect((await sql()`select actor from gymdost.audit where entity_id = ${c.paymentId}`)[0].actor).toBe("Boss");
    await expect(run({ memberId: await member(), ref: "inbox 1" })).rejects.toThrow(/already used/);
  });
});

describe("ledger", () => {
  let g: TestGym, d: Client, a: string, b: string;
  beforeAll(async () => {
    g = await newGym("Ledger Gym"); d = await g.staff("receptionist", "Sana");
    a = await member({ name: "Hina 100% Fit", dueDate: "2026-12-20" }, g); b = await member({ name: "Omar", dueDate: "2026-12-20" }, g);
    await setClock("2026-11-30T18:59:00Z"); await pay(g.owner, a, 5000); // 23:59 on 30 Nov in Karachi
    await setClock("2026-11-30T19:00:00Z"); await pay(d, a, 5000); // midnight, 1 Dec
    await setClock("2026-12-31T18:59:59Z"); await pay(d, b, 4000, { method: "raast", ref: "ABC-12345" }); // last second of December
    await setClock("2026-12-31T19:00:00Z"); await pay(d, b, 1000); // January
    await setClock("2026-12-05T10:00:00Z"); const x = await pay(d, b, 700);
    await g.owner.post(`/api/payments/${x.data.paymentId}/reverse`, { reason: "Wrong member" });
  });
  it("cuts months at midnight on the gym's clock and shows reversals without counting them", async () => {
    const dec = (await g.owner.get("/api/payments?month=2026-12")).data;
    expect(dec.rows.map((r: any) => [r.amount, r.status])).toEqual([[4000, "confirmed"], [700, "reversed"], [5000, "confirmed"]]);
    expect(dec.totals).toMatchObject({ amount: 9000, count: 2, reversedAmount: 700, reversedCount: 1 });
    expect(dec.totals.cash).toEqual([
      { date: "2026-12-05", staff: "Sana", amount: 0, count: 0, reversedAmount: 700, reversedCount: 1 },
      { date: "2026-12-01", staff: "Sana", amount: 5000, count: 1, reversedAmount: 0, reversedCount: 0 },
    ]);
    expect((await g.owner.get("/api/payments?month=2026-11")).data.totals.amount).toBe(5000);
    expect((await g.owner.get("/api/payments?month=2027-01")).data.totals.amount).toBe(1000);
    expect((await g.owner.get("/api/payments?month=all")).data.totals.amount).toBe(15000);
    expect((await g.owner.get("/api/payments?day=2026-12-01")).data.rows).toHaveLength(1);
  });
  it("searches and filters", async () => {
    const find = async (q: string) => (await g.owner.get(`/api/payments?month=all&${q}`)).data.rows.map((r: any) => `${r.memberName}:${r.amount}`);
    expect(await find("q=hina")).toHaveLength(2);
    expect(await find("q=100%25")).toHaveLength(2);
    expect(await find("q=%25")).toHaveLength(2); // a percent sign is just a character
    expect(await find("q=_")).toHaveLength(0);
    expect(await find("q=abc%2012345")).toEqual(["Omar:4000"]);
    expect(await find("q=0300%200000001")).toHaveLength(5);
    expect(await find("q=%231")).toHaveLength(1); // receipt number 1
    expect(await find("method=raast")).toEqual(["Omar:4000"]);
    expect(await find("method=digital")).toEqual(["Omar:4000"]);
    expect(await find("status=reversed")).toEqual(["Omar:700"]);
    const all = (await g.owner.get("/api/payments?month=all")).data;
    expect(all.staff.map((s: any) => s.name)).toEqual(["Owner of Ledger Gym", "Sana"]);
    expect(await find(`staff=${all.staff[0].id}`)).toEqual(["Hina 100% Fit:5000"]);
    expect((await g.owner.get("/api/payments?month=2026-13")).status).toBe(400);
    expect((await g.owner.get("/api/payments?staff=x")).status).toBe(422);
  });
  it("shows a receptionist payments but no totals, and a trainer or another gym nothing", async () => {
    const r = await d.get("/api/payments?month=2026-12");
    expect(r.data.rows).toHaveLength(3); expect(r.data.totals).toBeNull();
    const id = r.data.rows[0].id;
    expect((await d.get(`/api/payments/${id}`)).data).toMatchObject({ payment: { amount: 4000, memberName: "Omar" }, gym: { name: "Ledger Gym" } });
    expect((await owner.get(`/api/payments/${id}`)).status).toBe(404);
    expect((await trainer.get("/api/payments")).status).toBe(403);
    expect((await trainer.get(`/api/payments/${id}`)).status).toBe(403);
  });
  it("pages", async () => {
    const m = await member({}, g);
    await sql()`insert into gymdost.payments (gym_id, receipt_no, member_id, plan_name, price, amount, method, paid_at, recorded_name, source, cycles, prev_due, prev_anchor, period_from, period_to, credit_before, credit_after)
      select ${g.gymId}, 1000 + i, ${m}, 'x', 10, 10, 'cash', '2026-08-10T00:00:00Z', 'Old', 'import', 0, '2026-08-01', 1, '2026-08-01', '2026-08-01', 0, 10 from generate_series(1, 120) i`;
    const p3 = (await g.owner.get("/api/payments?month=2026-08&page=3")).data;
    expect(p3).toMatchObject({ total: 120, pages: 3, page: 3 }); expect(p3.rows).toHaveLength(20);
    expect((await g.owner.get("/api/payments?month=2026-08&page=99")).data.page).toBe(3);
  });
});
