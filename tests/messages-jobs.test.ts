import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { addDays, addMonths } from "../src/lib/dates";
import { extend, freeze, unfreeze } from "../src/server/services/members";
import { reversePayment } from "../src/server/services/payments";
import { newGym, sql, type TestGym } from "./helpers/client";
import { addMember, clock, inGym, messagesOf, pay, setGym, tick } from "./helpers/messages";

const brief = (rows: any[]) => rows.map((r) => `${r.name}:${r.template}:${r.status}`).sort();
const todo = async (g: TestGym) => (await messagesOf(g)).filter((m) => m.status === "todo").map((m) => `${m.name}:${m.template ?? ""}`).sort();
/** Other gyms in this database shouldn't add work to a test. */
beforeAll(async () => { await sql()`update gymdost.gyms set auto_reminders = false, daily_summary = false`; });
afterEach(async () => { await clock(null); await sql()`update gymdost.gyms set auto_reminders = false, daily_summary = false`; });

describe("reminders job", () => {
  it("prepares the three kinds once, only after the gym's own time, and leaves out who shouldn't get one", async () => {
    const g = await newGym("Rules Gym");
    const D = "2027-03-10";
    await addMember(g, { name: "Before", due: "2027-03-13" });
    await addMember(g, { name: "Today", due: D });
    await addMember(g, { name: "Late", due: "2027-03-08" });
    await addMember(g, { name: "Not a day", due: "2027-03-12" });
    await addMember(g, { name: "Not agreed", due: D, optIn: false });
    await addMember(g, { name: "No phone", due: D, phone: null });
    await addMember(g, { name: "Left", due: D, archived: true });
    await addMember(g, { name: "Frozen", due: "2027-03-13", frozen: ["2027-03-09", "2027-03-11"] });
    await addMember(g, { name: "Free", due: D, price: 0 });
    await addMember(g, { name: "Part paid", due: D, credit: 2000 });
    await clock(D, "09:59"); await tick("reminders");
    expect(await messagesOf(g)).toHaveLength(0);
    await clock(D, "10:00"); await tick("reminders");
    expect(await todo(g)).toEqual(["Before:before", "Late:overdue", "Part paid:today", "Today:today"]);
    await tick("reminders"); await Promise.all([tick("reminders"), tick("reminders")]);
    expect(await messagesOf(g)).toHaveLength(4);
    const part = (await messagesOf(g)).find((m) => m.name === "Part paid");
    expect(part.body).toContain("PKR 3,000");
    expect(part).toMatchObject({ channel: "click", automatic: true, about: D, created_by: "Nafaro" });
    const [line] = await sql()`select detail from gymdost.audit where gym_id = ${g.gymId} and action = 'Prepared WhatsApp reminders'`;
    expect(line.detail).toBe("4 to send");
  });
  it("makes up a missed run later the same day, also when the time is just before midnight", async () => {
    const g = await newGym("Missed Gym");
    await addMember(g, { name: "Today", due: "2027-03-10" });
    await clock("2027-03-10", "21:40"); await tick("reminders");
    expect(await todo(g)).toEqual(["Today:today"]);
    await setGym(g, { remind_time: "23:55" });
    await addMember(g, { name: "Second", due: "2027-03-10" });
    await clock("2027-03-10", "23:20"); await tick("reminders");
    expect(await todo(g)).toHaveLength(1);
    await clock("2027-03-10", "23:35"); await tick("reminders");
    expect(await todo(g)).toHaveLength(2);
  });
  it("follows each gym's own date and settings", async () => {
    const pk = await newGym("Karachi Gym"), ny = await newGym("New York Gym"), off = await newGym("Off Gym"), own = await newGym("Own Rules Gym"), ended = await newGym("Ended Gym");
    await setGym(ny, { timezone: "America/New_York" });
    await setGym(off, { auto_reminders: false });
    await setGym(own, { remind_days_before: 7, remind_on_day: false, remind_days_after: 0 });
    await sql()`update gymdost.subscriptions set status = 'suspended' where gym_id = ${ended.gymId}`;
    for (const g of [pk, ny, off, own, ended]) for (const n of [-2, 0, 3, 7]) await addMember(g, { name: `D${n}`, due: addDays("2027-03-15", n) });
    await clock("2027-03-15", "10:05"); await tick("reminders"); // still the evening of the 14th in New York, 01:05 at night there
    expect([await todo(pk), await todo(ny), await todo(off), await todo(own), await todo(ended)]).toEqual([["D-2:overdue", "D0:today", "D3:before"], [], [], ["D7:before"], []]);
    await clock("2027-03-15", "09:59", "America/New_York"); await tick("reminders"); // the day after their clocks changed
    expect(await todo(ny)).toEqual([]);
    await clock("2027-03-15", "10:00", "America/New_York"); await tick("reminders");
    expect(await todo(ny)).toEqual(["D-2:overdue", "D0:today", "D3:before"]);
  });
  it("one gym's failure doesn't stop the others", async () => {
    const bad = await newGym("Bad Gym"), good = await newGym("Good Gym");
    await addMember(bad, { name: "Boom", due: "2027-03-10" }); await addMember(good, { name: "Fine", due: "2027-03-10" });
    await sql().unsafe(`create function gymdost.boom() returns trigger language plpgsql as $$ begin if new.gym_id = '${bad.gymId}' then raise exception 'boom'; end if; return new; end $$;
      create trigger boom before insert on gymdost.messages for each row execute function gymdost.boom();`);
    try {
      await clock("2027-03-10");
      expect((await tick("reminders")).failed).toEqual([bad.gymId]);
      expect(await todo(good)).toEqual(["Fine:today"]);
      expect(await todo(bad)).toEqual([]);
    } finally { await sql().unsafe("drop function gymdost.boom() cascade"); }
    await tick("reminders");
    expect(await todo(bad)).toEqual(["Boom:today"]);
    await expect(setGym(bad, { timezone: "Asia/Nowhere" })).rejects.toThrow(/time zone/);
  });
  it("drops unsent reminders that no longer apply, and says why", async () => {
    const g = await newGym("Drops Gym");
    const ids: Record<string, string> = {};
    for (const n of ["Paid", "Part", "Frozen", "Left", "Stopped", "Number gone", "Untouched"]) ids[n] = await addMember(g, { name: n, due: "2027-03-13" });
    await clock("2027-03-10"); await tick("reminders");
    expect(await todo(g)).toHaveLength(7);
    await pay(g, "2027-03-10", ids.Paid);
    expect(await todo(g)).toContain("Paid:confirmed");
    expect(await todo(g)).not.toContain("Paid:before"); // gone in the same moment, not at the next run
    await pay(g, "2027-03-10", ids.Part, 1000);
    await inGym(g, "2027-03-10", (c) => freeze(c, ids.Frozen, 7, ""));
    await inGym(g, "", (c) => c.tx`update members set archived_at = now() where id = ${ids.Left}`);
    await inGym(g, "", (c) => c.tx`update members set opt_in = false where id = ${ids.Stopped}`);
    await inGym(g, "", (c) => c.tx`update members set phone = null where id = ${ids["Number gone"]}`);
    await tick("reminders");
    expect(await todo(g)).toEqual(["Paid:confirmed", "Part:before", "Part:partial", "Untouched:before"]);
    const why = Object.fromEntries((await messagesOf(g)).filter((m) => m.status === "skipped").map((m) => [m.name, m.error]));
    expect(why).toEqual({ Paid: "Paid, or the due date changed", Frozen: "Membership frozen", Left: "Left the gym", Stopped: "Doesn't agree to messages", "Number gone": "No phone number" });
    // the due day: "due soon" makes way for "due today"
    await clock("2027-03-13"); await tick("reminders");
    expect((await todo(g)).filter((x) => x.startsWith("Untouched"))).toEqual(["Untouched:today"]);
    // "due today" would be untrue tomorrow
    await clock("2027-03-14", "00:20"); await tick("reminders");
    expect((await todo(g)).filter((x) => x.startsWith("Untouched"))).toEqual([]);
  });
  it("doesn't repeat what staff did by hand that day, or what they skipped", async () => {
    const g = await newGym("By Hand Gym");
    const D = "2027-03-10";
    const [sent, waiting, skipped] = [await addMember(g, { name: "Sent", due: D }), await addMember(g, { name: "Waiting", due: D }), await addMember(g, { name: "Skipped", due: D })];
    await clock(D, "08:00");
    const byHand = async (id: string, action: string) => {
      await g.owner.ok("POST", "/api/messages/remind", { memberIds: [id], template: "before" }); // not the kind the clock would pick
      const m = (await g.owner.ok("GET", "/api/messages")).items.find((x: any) => x.memberId === id);
      await g.owner.ok("POST", `/api/messages/${m.id}`, { action, shown: m.rev });
    };
    await byHand(sent, "open");
    await g.owner.ok("POST", "/api/messages/remind", { memberIds: [waiting] });
    await clock(D); await tick("reminders");
    expect(await todo(g)).toEqual(["Skipped:today", "Waiting:today"]);
    expect((await messagesOf(g)).find((m) => m.name === "Waiting").automatic).toBe(false);
    const m = (await g.owner.ok("GET", "/api/messages")).items.find((x: any) => x.memberId === skipped);
    await g.owner.ok("POST", `/api/messages/${m.id}`, { action: "skip" });
    await tick("reminders");
    expect(await todo(g)).toEqual(["Waiting:today"]);
  });
  it("drops what nobody sent for 3 days, and doesn't bring it back", async () => {
    const g = await newGym("Old Gym");
    await setGym(g, { remind_days_before: 7, remind_on_day: false });
    const id = await addMember(g, { name: "Slow", due: "2027-03-17" });
    await clock("2027-03-10"); await tick("reminders"); await pay(g, "2027-03-10", await addMember(g, { name: "Receipt", due: "2027-03-10" }));
    await clock("2027-03-13", "10:00"); await tick("reminders");
    expect(await todo(g)).toHaveLength(2);
    await clock("2027-03-13", "10:10"); await tick("reminders");
    expect(await todo(g)).toEqual([]);
    expect((await messagesOf(g)).map((m) => m.error)).toEqual(["Not sent within 3 days", "Not sent within 3 days"]);
    expect(id).toBeTruthy();
  });
  it("prepares the reminder again when a payment is reversed or a freeze ends the same day", async () => {
    const g = await newGym("Back Gym");
    const a = await addMember(g, { name: "Reversed", due: "2027-03-10" }), b = await addMember(g, { name: "Unfrozen", due: "2027-03-13" });
    await clock("2027-03-10"); await tick("reminders");
    const p = await pay(g, "2027-03-10", a);
    await inGym(g, "2027-03-10", (c) => freeze(c, b, 10, "")); await tick("reminders");
    expect(await todo(g)).toEqual(["Reversed:confirmed"]);
    await inGym(g, "2027-03-10", (c) => reversePayment({ ...c, role: "owner" }, p.paymentId, "Typed twice"));
    await inGym(g, "2027-03-10", (c) => unfreeze(c, b)); await tick("reminders");
    expect(await todo(g)).toEqual(["Reversed:today", "Unfrozen:before"]);
  });
  it("a whole month and a half, day by day: exactly the right reminders, none twice, none missing", async () => {
    const g = await newGym("Month Gym");
    const start = "2027-01-20", days = 48; // to 8 March: crosses a 31st and the short February
    interface M { id: string; name: string; due: string; anchor: number; pays: number | null; frozenUntil: string; archived: boolean; optIn: boolean }
    const people: M[] = [];
    const add = async (name: string, due: string, pays: number | null, x: Partial<M> = {}) => {
      const m: M = { name, due, anchor: Number(due.slice(8)), pays, frozenUntil: "", archived: false, optIn: true, id: "", ...x };
      m.id = await addMember(g, { name, due, optIn: m.optIn }); people.push(m);
    };
    await add("On the 31st, pays on the day", "2027-01-31", 0);
    await add("On the 30th, pays 2 days late", "2027-01-30", 2);
    await add("On the 29th, pays 3 days late", "2027-01-29", 3);
    await add("On the 28th, pays a day early", "2027-01-28", -1);
    await add("On the 1st, never pays", "2027-02-01", null);
    await add("Already late, never pays", "2027-01-18", null);
    await add("On the 5th, pays 4 days early", "2027-02-05", -4);
    await add("Not agreed", "2027-01-31", null, { optIn: false });
    await add("Freezes", "2027-02-10", 1);
    await add("Leaves", "2027-02-03", 1);
    await add("Extended", "2027-02-20", 1);
    const wanted: string[] = [];
    for (let i = 0; i < days; i++) {
      const today = addDays(start, i);
      // What a careful receptionist would write down by hand at ten o'clock.
      for (const m of people) {
        if (!m.optIn || m.archived || m.frozenUntil >= today) continue;
        if (addDays(today, 3) === m.due) wanted.push(`${today} ${m.name} before`);
        if (today === m.due) wanted.push(`${today} ${m.name} today`);
        if (addDays(m.due, 2) === today) wanted.push(`${today} ${m.name} overdue`);
      }
      await clock(today, "00:10"); await tick("reminders");
      await clock(today, i % 5 === 3 ? "22:15" : "10:05"); await tick("reminders"); // some mornings the clock was down
      await tick("reminders");
      await clock(today, "23:00");
      if (today === "2027-02-08") { const m = people.find((x) => x.name === "Freezes")!; await inGym(g, today, (c) => freeze(c, m.id, 10, "")); m.due = addDays(m.due, 10); m.anchor = Number(m.due.slice(8)); m.frozenUntil = addDays(today, 9); }
      if (today === "2027-02-15") { const m = people.find((x) => x.name === "Leaves")!; await inGym(g, "", (c) => c.tx`update members set archived_at = now() where id = ${m.id}`); m.archived = true; }
      if (today === "2027-02-18") { const m = people.find((x) => x.name === "Extended")!; await inGym(g, today, (c) => extend(c, m.id, 5, "Eid")); m.due = addDays(m.due, 5); m.anchor = Number(m.due.slice(8)); }
      for (const m of people) if (m.pays !== null && !m.archived && addDays(m.due, m.pays) === today) {
        const r = await pay(g, today, m.id);
        m.due = addMonths(m.due, 1, m.anchor);
        expect(r.dueDate).toBe(m.due);
      }
    }
    const got = (await messagesOf(g)).filter((m) => m.automatic).map((m) => `${new Date(m.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" })} ${m.name} ${m.template}`);
    expect(wanted.length).toBeGreaterThan(25);
    expect(wanted).toContain("2027-02-28 On the 31st, pays on the day today");
    expect(got.sort()).toEqual(wanted.sort());
    expect(new Set(got).size).toBe(got.length);
  });
  it("handles 300 gyms in one run, and an idle run is quick", async () => {
    await sql()`with g as (insert into gymdost.gyms (slug, name, approval) select 'many-' || i, 'Many ' || i, 'open' from generate_series(1, 300) i returning id),
      p as (insert into gymdost.plans (gym_id, name, price) select id, 'Monthly', 5000 from g returning id, gym_id)
      insert into gymdost.members (gym_id, code, name, phone, plan_id, join_date, due_date, anchor_day, opt_in)
      select p.gym_id, i, 'M' || i, '+9230' || lpad(i::text, 8, '0'), p.id, '2027-01-01', date '2027-03-01' + (i % 30), 1 + (i % 28), true from p, generate_series(1, 150) i`;
    await clock("2027-03-10");
    const t0 = Date.now(), r = await tick("reminders"), t1 = Date.now(), again = await tick("reminders"), t2 = Date.now();
    process.stderr.write(`300 gyms, 45,000 members: first run ${t1 - t0} ms, idle run ${t2 - t1} ms\n`);
    expect(r).toMatchObject({ prepared: 300 * 15, gyms: 300 });
    expect(again.prepared).toBe(0);
    expect(t1 - t0).toBeLessThan(25_000);
    expect(t2 - t1).toBeLessThan(5_000);
    await sql()`delete from gymdost.gyms where slug like 'many-%'`;
  });
});

describe("evening summary", () => {
  it("tells the owner about the day, once, and only at the chosen time", async () => {
    const g = await newGym("Summary Gym");
    const D = "2027-04-15";
    const [a, b, c] = [await addMember(g, { name: "A", due: "2027-04-15" }), await addMember(g, { name: "B", due: "2027-04-15" }), await addMember(g, { name: "C", due: "2027-04-15" })];
    await addMember(g, { name: "Tomorrow", due: "2027-04-16", credit: 1000 }); await addMember(g, { name: "Tomorrow, left", due: "2027-04-16", archived: true });
    await clock("2027-04-14", "23:50"); await pay(g, "2027-04-14", a); // yesterday
    await clock(D, "00:10"); await pay(g, D, b);
    await clock(D, "20:00"); await pay(g, D, c, 5000, "raast");
    const wrong = await pay(g, D, c, 700);
    await inGym(g, D, (x) => reversePayment({ ...x, role: "owner" }, wrong.paymentId, "Typed twice"));
    await sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result) select ${g.gymId}, ${a}, ${D + "T12:00:00+05:00"}::timestamptz + make_interval(mins => i), 'desk', case when i = 3 then 'blocked' else 'allowed' end from generate_series(1, 3) i`;
    await sql()`insert into gymdost.inbox_items (gym_id, via) values (${g.gymId}, 'link')`;
    await sql()`update gymdost.gyms set daily_summary = true where id = ${g.gymId}`;
    await clock(D, "21:59"); await tick("summary");
    const mine = async () => (await messagesOf(g)).filter((m) => m.template === "summary");
    expect(await mine()).toHaveLength(0);
    await clock(D, "22:00"); await tick("summary"); await tick("summary");
    const [s, ...more] = await mine();
    expect(more).toHaveLength(0);
    expect(s).toMatchObject({ member_id: null, about: D, status: "todo", phone: `+92${g.phone.slice(1)}` });
    expect(s.body.split("\n").slice(0, 3)).toEqual(["Summary Gym, Thu 15 Apr", "", "Collected: PKR 10,000 from 2 payments"]);
    expect(s.body.split("\n").slice(3)).toEqual(expect.arrayContaining(["- Cash: PKR 5,000", "- Raast: PKR 5,000", "Reversed: PKR 700 (1)", "Screenshots waiting: 1", "Check-ins: 2, turned away 1", "Due tomorrow: 1 member, PKR 4,000"]));
    // a payment after ten still counts, because the text is worked out again when it is opened
    await clock(D, "23:10"); await pay(g, D, a);
    const { summary } = await g.owner.ok("GET", "/api/messages");
    expect(summary.body).toContain("PKR 15,000 from 3 payments");
    // the next evening replaces it
    await clock("2027-04-16", "22:05"); await tick("summary");
    expect((await mine()).map((m) => [m.about, m.status, m.error])).toEqual([[D, "skipped", "Replaced by a newer summary"], ["2027-04-16", "todo", null]]);
  });
  it("is made up after midnight when the evening was missed, and a night-time hour means the day that ended", async () => {
    const g = await newGym("Night Gym"), late = await newGym("Late Gym"), empty = await newGym("Empty Gym"), quiet = await newGym("No Number Gym");
    for (const x of [g, late, quiet]) await addMember(x, { name: "M", due: "2027-05-01" });
    await setGym(quiet, { owner_phone: null }); await setGym(late, { daily_summary_time: "01:00" });
    for (const x of [g, late, empty, quiet]) await setGym(x, { daily_summary: true });
    const days = async (x: TestGym) => (await messagesOf(x)).filter((m) => m.template === "summary").map((m) => m.about);
    await clock("2027-04-20", "00:40"); await tick("summary");
    expect([await days(g), await days(late)]).toEqual([["2027-04-19"], []]);
    await clock("2027-04-20", "01:05"); await tick("summary"); await clock("2027-04-20", "21:00"); await tick("summary");
    expect([await days(g), await days(late), await days(empty), await days(quiet)]).toEqual([["2027-04-19"], ["2027-04-19"], [], []]);
  });
});
