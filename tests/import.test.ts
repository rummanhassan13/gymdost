import Papa from "papaparse";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanPhone, dateOrder, decodeSheet, guessColumns, guessMonths, nextOwnDay, pickRows, readDate, readMoney, readTable, settleDate, type FieldKey, type SheetRow } from "../src/lib/import";
import { type Client, newGym, setClock, type TestGym } from "./helpers/client";
import { sql } from "./helpers/gymdb";

/** The same steps the page takes with a file. */
const load = (text: string, map?: Partial<Record<FieldKey, number>>) => {
  const s = readTable(Papa.parse<string[]>(text, { skipEmptyLines: false }).data)!;
  return { sheet: s, map: map ?? guessColumns(s), rows: pickRows(s, map ?? guessColumns(s)) };
};
const iso = (v: string, order: "dmy" | "mdy" = "dmy") => { const d = settleDate(readDate(v), order); return d && ("iso" in d ? d.iso : d.error); };

describe("reading cells", () => {
  it("reads phone numbers however they were typed", () => {
    for (const v of ["0300-0000142", "03000000142", "+92 300 0000142", "923000000142", "00923000000142", "3000000142", "3000000142.0", "'03000000142", "۰۳۰۰۰۰۰۰۱۴۲", "0300 0000142 / 0321-0000999", "0300-0000142, 0321-0000999", "0300 0000142 (home)"]) expect(cleanPhone(v).phone, v).toBe("+923000000142");
    expect(cleanPhone("03000000142")).toEqual({ phone: "+923000000142" });
    expect(cleanPhone("3E+09").error).toMatch(/Excel shortened/); expect(cleanPhone("3.00000142E+09").error).toMatch(/Excel shortened/);
    for (const v of ["0300555012", "042-35550000", "abc", "+971500000000"]) expect(cleanPhone(v).error, v).toBeTruthy();
    for (const v of ["", " ", "-", "N/A", "nil", undefined]) expect(cleanPhone(v)).toEqual({ phone: null });
  });
  it("reads money", () => {
    const t: [string, number | null | undefined][] = [["5000", 5000], ["Rs. 5,000/-", 5000], ["PKR 5,000.00", 5000], ["5k", 5000], ["4.5K", 4500], ["1,25,000", 125000], ["5.000", 5000], ["۵۰۰۰", 5000], ["(500)", -500], ["-500", -500], ["", null], ["-", null], ["free", 0], ["0", 0], ["five", undefined], ["5000 + 500", undefined], ["12.50", undefined]];
    for (const [v, n] of t) expect(readMoney(v), v).toBe(n);
  });
  it("reads dates in the usual ways", () => {
    const t: [string, string][] = [["14/03/2025", "2025-03-14"], ["14-3-25", "2025-03-14"], ["14.03.2025", "2025-03-14"], ["2025-03-14", "2025-03-14"], ["2025/3/14", "2025-03-14"], ["14 Mar 2025", "2025-03-14"], ["14-Mar-25", "2025-03-14"], ["14th March, 2025", "2025-03-14"],
      ["March 14, 2025", "2025-03-14"], ["45730", "2025-03-14"], ["45730.75", "2025-03-14"], ["14/03/2025 00:00", "2025-03-14"], ["2025-03-14T00:00:00Z", "2025-03-14"], ["۱۴/۰۳/۲۰۲۵", "2025-03-14"], ["۱۴ مارچ ۲۰۲۵", "2025-03-14"], ["29/02/2024", "2024-02-29"], ["1 Sept 2025", "2025-09-01"], ["3/14/2025", "2025-03-14"]];
    for (const [v, d] of t) expect(iso(v), v).toBe(d);
    expect(iso("03/04/2025")).toBe("2025-04-03"); expect(iso("03/04/2025", "mdy")).toBe("2025-03-04");
    for (const v of ["31/02/2025", "29/02/2025", "2025-13-01", "0/5/2025", "99/99/2025"]) expect(iso(v), v).toMatch(/no such date/i);
    for (const v of ["14 Mar", "14/3"]) expect(iso(v), v).toMatch(/no year/);
    for (const v of ["soon", "5", "5000", "14032025"]) expect(iso(v), v).toMatch(/Can't read/);
    expect(readDate(" - ")).toBeNull();
  });
  it("asks which way round only when the sheet doesn't show it", () => {
    const o = (...v: string[]) => { const r = dateOrder(v.map(readDate)); return [r.order, !!r.unsure]; };
    expect(o("03/04/2025", "14/03/2025")).toEqual(["dmy", false]);
    expect(o("03/04/2025", "03/14/2025")).toEqual(["mdy", false]);
    expect(o("03/04/2025", "05/06/2025")).toEqual(["dmy", true]);
    expect(o("03/04/2025", "14/03/2025", "03/14/2025")).toEqual(["dmy", true]); // Excel half-converted it
    expect(o("05/05/2025", "3 Apr 2025", "45730")).toEqual(["dmy", false]);
  });
  it("guesses plan lengths and the next due day", () => {
    expect(["Gym", "3 Months", "Quarterly", "6-month", "Half yearly", "Annual", "Gold 1 month"].map(guessMonths)).toEqual([1, 3, 3, 6, 6, 12, 1]);
    expect(nextOwnDay("2025-03-14", 1, "2026-12-22")).toBe("2027-01-14");
    expect(nextOwnDay("2025-01-31", 1, "2026-02-10")).toBe("2026-02-28");
    expect(nextOwnDay("2026-01-22", 3, "2026-12-22")).toBe("2027-01-22");
    expect(nextOwnDay("2026-11-22", 1, "2026-12-22")).toBe("2026-12-22");
  });
});

describe("reading files", () => {
  it("knows the short way to write expiry", () => {
    expect(load("Name,Mobile,Exp Date\nAli,03001234567,25/12/2026\nSana,03001234568,26/12/2026").map.due).toBe(2);
  });
  it("finds the columns by name and by what is in them", () => {
    expect(load("S.No,Father Name,Member Name,Mobile No,Package,Fees,Joining Date,Expiry\n1,Akram,Bilal,03000000001,Gym,5000,14/03/2025,14/04/2026").map).toEqual({ name: 2, phone: 3, plan: 4, fee: 5, joined: 6, due: 7 });
    expect(load("Naam;WhatsApp;Dues;Due Date;Device ID;Remarks\nBilal;03000000001;500;14/04/2026;12;ok").map).toEqual({ name: 0, phone: 1, owes: 2, due: 3, code: 4, notes: 5 });
    expect(load("نام,موبائل,فیس\nمحمد علی,03000000001,5000").map).toEqual({ name: 0, phone: 1, fee: 2 });
    expect(load("Name,Due\nBilal,5000").map).toEqual({ name: 0 }); // an amount under "Due" isn't a date
  });
  it("keeps Excel's row numbers past a title, blank lines and empty rows", () => {
    const { rows, sheet } = load("Iron House members 2026,,\n\nName,Phone,Fee\n\nBilal,03000000001,5000\n,,\n  , ,\n\"Ali\nRaza\",03000000002,5000\n\n");
    expect(sheet.headers).toEqual(["Name", "Phone", "Fee"]);
    expect(rows).toEqual([{ row: 5, name: "Bilal", phone: "03000000001", fee: "5000" }, { row: 8, name: "Ali Raza", phone: "03000000002", fee: "5000" }]);
  });
  it("reads a sheet with no column names, semicolons, tabs, and Excel's other encodings", () => {
    const bare = load("Bilal Khan;03000000001;5000\nSana Mir;03000000002;4500");
    expect(bare.map).toMatchObject({ name: 0, phone: 1 }); expect(bare.rows).toHaveLength(2); expect(bare.rows[0].row).toBe(1);
    expect(load("Name\tPhone\nBilal\t03000000001").rows[0].phone).toBe("03000000001");
    const text = "Name,Phone\nمحمد علی,03000000001";
    const u16 = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]));
    expect(load(decodeSheet(u16)).rows[0].name).toBe("محمد علی");
    expect(load(decodeSheet(new Uint8Array(Buffer.from("\ufeff" + text)))).rows[0].name).toBe("محمد علی");
    expect(decodeSheet(new Uint8Array([0xe3, 0xcd, 0xe3, 0xcf]))).toBe("محمد"); // Windows Arabic page
    expect(readTable([[""], [" ", ""]])).toBeNull();
  });
});

describe("importing", () => {
  let g: TestGym, owner: Client;
  const send = (rows: SheetRow[], o: object = {}, c = owner) => c.post("/api/import", { fileName: "register.csv", rows, optIn: true, dryRun: false, ...o });
  const preview = (rows: SheetRow[], o: object = {}) => owner.ok("POST", "/api/import", { fileName: "register.csv", rows, optIn: true, dryRun: true, ...o });
  const members = () => sql()`select m.*, m.due_date::text as due, m.join_date::text as joined, p.name as plan, p.price from gymdost.members m join gymdost.plans p on p.id = m.plan_id where m.gym_id = ${g.gymId} order by m.code`;
  const undo = async (c = owner) => c.post(`/api/import/${(await owner.ok("GET", "/api/import")).id}/undo`);
  beforeAll(() => setClock("2026-12-22T10:00:00Z"));
  beforeEach(async () => { g = await newGym("Import Gym"); owner = g.owner; });
  afterAll(() => setClock(null));

  it("brings a messy sheet across exactly", async () => {
    const { rows } = load([
      "Iron House,,,,,,,,", "", "Name;Mobile No;Package;Fees;Joining Date;Expiry;Balance;Gender;Notes",
      "  محمد   علی ;0300-0000001;Gym + Cardio;6,500;14/03/2025;05/01/2027;;M;",
      "Sana Mir;+92 300 0000002;monthly;5000;31/01/2025;;Rs. 1,000/-;Female;Knee injury",
      ";;;;;;;;",
      "Omar Farid;923000000003;Gym+Cardio ;6500;45730;46388;-500;x;",
      "Zara Noor;3000000004;Gym + Cardio;4000;02 Jul 2025;20-Dec-26;;;",
      "Hassan Javed;;Quarterly;13500;;;;;",
    ].join("\n"));
    const p = await preview(rows);
    expect(p).toMatchObject({ ready: 5, bad: 0, dates: { ask: null, order: "dmy" } });
    expect(p.plans.map((x: any) => [x.text, x.members, x.isNew, x.choice])).toEqual([
      ["Gym + Cardio", 3, true, { name: "Gym + Cardio", price: 6500, months: 1 }], ["monthly", 1, false, { planId: g.planId }], ["Quarterly", 1, true, { name: "Quarterly", price: 13500, months: 3 }],
    ]);
    expect(await members()).toHaveLength(0); // looking changes nothing
    const r = await send(rows, { plans: { "gym+cardio": { name: "Gym plus", price: 6500, months: 1 } } }); // renamed on the way in
    expect(r.data.saved.members).toBe(5);
    const all = await members();
    expect(all.map((m) => [m.name, m.phone, m.plan, m.custom_price, m.joined, m.due, m.anchor_day, m.credit, m.gender, m.code, m.opt_in])).toEqual([
      ["محمد علی", "+923000000001", "Gym plus", null, "2025-03-14", "2027-01-05", 5, 0, "M", 1001, true],
      ["Sana Mir", "+923000000002", "Monthly", null, "2025-01-31", "2026-12-31", 31, -1000, "F", 1002, true],
      ["Omar Farid", "+923000000003", "Gym plus", null, "2025-03-14", "2027-01-01", 1, 500, null, 1003, true],
      ["Zara Noor", "+923000000004", "Gym plus", 4000, "2025-07-02", "2026-12-20", 20, 0, null, 1004, true],
      ["Hassan Javed", null, "Quarterly", null, "2026-12-22", "2026-12-22", 22, 0, null, 1005, false],
    ]);
    expect(all[1].notes).toBe("Knee injury");
    const log = await sql()`select actor, detail from gymdost.audit where gym_id = ${g.gymId} and action = 'Imported members'`;
    expect(log).toHaveLength(1); expect(log[0].detail).toContain("5 members from register.csv · 2 new plans");
    // The new members work like any others
    expect((await owner.ok("POST", "/api/payments", { memberId: all[1].id, amount: 6000, method: "cash" }))).toMatchObject({ renewed: true, dueDate: "2027-01-31" });
  });
  it("saves nothing when any row has a problem, and says which and why", async () => {
    await send([{ row: 2, name: "Old Friend", phone: "03000000009" }]);
    const rows: SheetRow[] = [
      { row: 2, name: "Good One", phone: "03000000001", due: "20/12/2026" }, { row: 3, name: "", phone: "03000000002" }, { row: 4, name: "Bad Phone", phone: "0300555" }, { row: 5, name: "Bad Date", phone: "03000000003", due: "31/02/2026" },
      { row: 6, name: "old  FRIEND", phone: "+92 300 0000009" }, { row: 7, name: "Good One", phone: "0300-0000001" }, { row: 8, name: "Sister", phone: "03000000001" }, { row: 9, name: "Fee", phone: "03000000005", fee: "abc" }, { row: 10, name: "x".repeat(121), phone: "03000000006" },
      { row: 11, name: "Far", phone: "03000000007", due: "20/12/2062" }, { row: 12, name: "Balance", phone: "03000000008", owes: "some" },
    ];
    const r = await send(rows);
    expect(r.status).toBe(422); expect(r.error?.code).toBe("bad_rows"); expect(r.error?.message).toContain("Nothing was saved. 9 rows have a problem, starting with row 3: Name missing");
    expect(Object.fromEntries(r.error!.data.rows.filter((x: any) => x.errors.length).map((x: any) => [x.row, x.errors.join("; ")]))).toEqual({
      3: "Name missing", 4: "Phone number isn't a Pakistani mobile", 5: 'Due date "31/02/2026": There\'s no such date', 6: "Already a member, number 1001", 7: "Same name and phone as row 2",
      9: 'Can\'t read the fee "abc"', 10: "Name is too long", 11: "Due date is more than 5 years away", 12: 'Can\'t read the balance "some"',
    });
    expect(r.error!.data.rows.find((x: any) => x.row === 8).notes).toContain("Shares a phone with Good One");
    expect(await members()).toHaveLength(1);
    const left = await send(rows, { leaveOut: [3, 4, 5, 6, 7, 9, 10, 11, 12] });
    expect(left.data).toMatchObject({ leftOut: 9, saved: { members: 2 } });
    expect(await members()).toHaveLength(3);
    expect((await send(rows, { leaveOut: rows.map((x) => x.row) })).error?.code).toBe("empty");
  });
  it("won't guess between 3 April and 4 March", async () => {
    const rows = [{ row: 2, name: "A", phone: "03000000001", due: "03/01/2027" }];
    expect((await preview(rows)).dates.ask).toEqual({ example: "3/1/2027", dmy: "3 January 2027", mdy: "1 March 2027" });
    expect((await send(rows)).error?.code).toBe("date_order");
    expect(await members()).toHaveLength(0);
    await send(rows, { dateOrder: "mdy" });
    expect((await members())[0].due).toBe("2027-03-01");
  });
  it("needs a price for a new plan, and won't add a second plan with the same name", async () => {
    const rows = [{ row: 2, name: "A", phone: "03000000001", plan: "Gold" }];
    expect((await send(rows)).error?.message).toContain('Plan "Gold": Enter a price');
    expect((await send(rows, { plans: { gold: { name: "MONTHLY", price: 1, months: 1 } } })).error?.message).toContain("already have a plan");
    const stranger = await newGym("Stranger");
    expect((await send(rows, { plans: { gold: { planId: stranger.planId } } })).error?.message).toContain("Choose one of your plans");
    expect((await send(rows, { plans: { gold: { planId: g.planId } } })).status).toBe(200);
  });
  it("uses the fee when there is no plan column", async () => {
    await sql()`insert into gymdost.plans (gym_id, name, price, sort) values (${g.gymId}, 'Cardio', 7000, 5)`;
    await send([{ row: 2, name: "A", phone: "03000000001", fee: "7000" }, { row: 3, name: "B", phone: "03000000002", fee: "4200" }, { row: 4, name: "C", phone: "03000000003" }]);
    expect((await members()).map((m) => [m.name, m.plan, m.custom_price])).toEqual([["A", "Cardio", null], ["B", "Monthly", 4200], ["C", "Monthly", null]]);
  });
  it("keeps the numbers of people already on the door machine and starts new ones above them", async () => {
    await send([{ row: 2, name: "A", phone: "03000000001", code: "12" }, { row: 3, name: "B", phone: "03000000002", code: "2040" }, { row: 4, name: "C", phone: "03000000003" }]);
    expect((await members()).map((m) => m.code)).toEqual([12, 2040, 2041]);
    const again = await send([{ row: 2, name: "D", phone: "03000000004", code: "12" }, { row: 3, name: "E", phone: "03000000005", code: "9" }, { row: 4, name: "F", phone: "03000000006", code: "9" }, { row: 5, name: "G", phone: "03000000007", code: "A7" }]);
    expect(again.error!.data.rows.map((r: any) => r.errors[0])).toEqual(["Door number 12 belongs to A", undefined, "Door number 9 is also on row 3", 'Door number "A7" isn\'t a number']);
  });
  it("only opts people in to messages when the gym says they agreed", async () => {
    await send([{ row: 2, name: "A", phone: "03000000001" }], { optIn: false });
    expect((await members())[0]).toMatchObject({ opt_in: false, opt_in_at: null });
  });
  it("adds the file once when two people import it at the same moment", async () => {
    const mgr = await g.staff("manager"), rows = [{ row: 2, name: "A", phone: "03000000001", plan: "Gold", fee: "9000" }, { row: 3, name: "B", phone: "03000000002" }];
    const rs = await Promise.all([send(rows), send(rows, {}, mgr), send(rows)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 422, 422]);
    expect(await members()).toHaveLength(2);
  });
  it("takes 5,000 members and refuses 5,001", async () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ row: i + 2, name: `Member ${i}`, phone: `0300${String(1000000 + i)}`, plan: i % 2 ? "Gym" : "Gym + Cardio", fee: i % 2 ? "5000" : "6500", due: "28/12/2026", joined: "14/03/2025" }));
    expect((await send(many(5001))).error?.message).toContain("up to 5,000 members");
    const r = await send(many(5000));
    expect(r.data.saved.members).toBe(5000);
    expect((await sql()`select count(*)::int as n, count(distinct code)::int as c, max(code) as top from gymdost.members where gym_id = ${g.gymId}`)[0]).toEqual({ n: 5000, c: 5000, top: 6000 });
    const t = Date.now();
    expect((await owner.ok("GET", "/api/dashboard")).money.outstandingCount).toBe(5000);
    expect(Date.now() - t).toBeLessThan(3000);
    expect((await undo()).data.members).toBe(5000);
    expect(await members()).toHaveLength(0);
  });
  it("is only for the owner and manager", async () => {
    for (const role of ["receptionist", "trainer"] as const) { const c = await g.staff(role); expect((await send([{ row: 2, name: "A" }], {}, c)).status).toBe(403); expect((await c.get("/api/import")).status).toBe(403); }
    expect((await owner.post("/api/import", { fileName: "x", rows: [{ row: 2, name: "A" }] })).status).toBe(422); // must say whether it is a trial run
  });

  describe("undo", () => {
    const rows = [{ row: 2, name: "A", phone: "03000000001", plan: "Gold", fee: "9000" }, { row: 3, name: "B", phone: "03000000002" }];
    it("takes the members and the plans it made back out, once", async () => {
      await sql()`insert into gymdost.members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) values (${g.gymId}, 5, 'Before', ${g.planId}, '2026-01-01', '2026-01-01', 1)`;
      await send(rows);
      expect(await owner.ok("GET", "/api/import")).toMatchObject({ members: 2, undo: "ok", undoneAt: null, fileName: "register.csv" });
      const { id } = await owner.ok("GET", "/api/import");
      const stranger = await newGym("Stranger 2");
      expect((await stranger.owner.post(`/api/import/${id}/undo`)).status).toBe(404);
      expect((await (await g.staff("receptionist")).post(`/api/import/${id}/undo`)).status).toBe(403);
      const both = await Promise.all([undo(), owner.post(`/api/import/${id}/undo`)]);
      expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await members()).map((m) => m.name)).toEqual(["Before"]);
      expect((await sql()`select name from gymdost.plans where gym_id = ${g.gymId}`).map((p) => p.name)).toEqual(["Monthly"]);
      expect((await send(rows)).status).toBe(200); // and it can be done again
    });
    it("stops after a payment, a visit, a screenshot, a newer import or 24 hours", async () => {
      await send(rows);
      const [a] = await members();
      await sql()`insert into gymdost.checkins (gym_id, member_id, at, method, result) values (${g.gymId}, ${a.id}, now(), 'qr', 'blocked')`;
      expect((await undo()).error?.code).toBe("visited");
      await sql()`delete from gymdost.checkins where gym_id = ${g.gymId}`;
      await sql()`insert into gymdost.inbox_items (gym_id, via, member_id) values (${g.gymId}, 'link', ${a.id})`;
      expect((await undo()).error?.code).toBe("screenshot");
      await sql()`delete from gymdost.inbox_items where gym_id = ${g.gymId}`;
      const first = (await owner.ok("GET", "/api/import")).id;
      await setClock("2026-12-22T11:00:00Z");
      await send([{ row: 2, name: "C", phone: "03000000003" }]);
      expect((await owner.post(`/api/import/${first}/undo`)).error?.code).toBe("not_last");
      expect((await undo()).status).toBe(200);
      await setClock("2026-12-23T10:30:00Z");
      expect((await owner.ok("GET", "/api/import")).undo).toBe("too_old");
      expect((await undo()).error?.code).toBe("too_old");
      await setClock("2026-12-22T12:00:00Z");
      const p = await owner.ok("POST", "/api/payments", { memberId: a.id, amount: 100, method: "cash" });
      await owner.ok("POST", `/api/payments/${p.paymentId}/reverse`, { reason: "Just a test" });
      expect((await undo()).error?.code).toBe("paid"); // a reversed payment is still a record
      expect(await members()).toHaveLength(2);
      await setClock("2026-12-22T10:00:00Z");
    });
    it("never loses a payment made at the same moment", async () => {
      for (let i = 0; i < 6; i++) {
        await send(rows);
        const [a] = await members();
        const [u, p] = await Promise.all([undo(), owner.post("/api/payments", { memberId: a.id, amount: 9000, method: "cash" })]);
        expect([u.status, p.status]).toEqual(u.status === 200 ? [200, 404] : [409, 200]);
        if (p.status === 200) { expect(await members()).toHaveLength(2); return; }
        expect(await members()).toHaveLength(0);
      }
    });
    it("keeps people as left once they're on the door machine, and refuses when their fingerprints were there first", async () => {
      const door = async (m: string) => {
        const [d] = await sql()`insert into gymdost.devices (gym_id, name, serial) values (${g.gymId}, 'Door', ${"S" + Math.random().toString(36).slice(2, 12)}) returning id`;
        await sql()`insert into gymdost.device_members (device_id, gym_id, member_id, state) values (${d.id}, ${g.gymId}, ${m}, 'enabled')`;
      };
      await send(rows);
      await door((await members())[0].id);
      expect((await undo()).data).toEqual({ members: 2, kept: true });
      expect((await members()).every((m) => m.archived_at)).toBe(true);
      expect((await send(rows)).error?.message).toBe(undefined); // the same sheet can still be brought in properly
      const g2 = await newGym("Door Gym"); g = g2; owner = g2.owner;
      await send([{ row: 2, name: "A", phone: "03000000001", code: "4" }]);
      await door((await members())[0].id);
      expect((await undo()).error?.code).toBe("on_door");
    });
  });
});
