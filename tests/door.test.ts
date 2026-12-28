import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakeDevice } from "../scripts/fake-device";
import { doorCaller } from "../src/server/services/door";
import { BASE, Client, newGym, setClock, sql, type TestGym } from "./helpers/client";
import { addMachine, addMember, machine, newSerial, scansOf } from "./helpers/door";

const SECRET = () => process.env.GATEWAY_SECRET!;
/** A call as the gateway would pass it on. */
const device = (path: string, init: RequestInit & { ip?: string; secret?: string | null } = {}) =>
  fetch(BASE() + path, { ...init, headers: { ...(init.secret === null ? {} : { "x-gateway-secret": init.secret ?? SECRET() }), "x-device-ip": init.ip ?? "203.0.113.5" } });
let at = "2026-12-22T10:00:00Z"; // 15:00 in Lahore, the 22nd
const clock = async (iso: string) => { at = iso; await setClock(iso); };
const later = (min: number) => clock(new Date(Date.parse(at) + min * 60_000).toISOString());
const edit = (id: string, set: Record<string, unknown>) => sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`update members set ${tx(set as any)} where id = ${id}`; });
const pay = (id: string, due: string) => edit(id, { due_date: due, anchor_day: Number(due.slice(8)) });
afterEach(() => setClock(null));

describe("who gets an answer", () => {
  let g: TestGym;
  beforeAll(async () => { g = await newGym("Answers"); });
  it("only calls through the gateway, for registered machines, with the right key", async () => {
    const { serial, key, id } = await addMachine(g);
    const ask = `/d/${key}/iclock/cdata?SN=${serial}&options=all`;
    expect((await device(ask, { secret: null })).status).toBe(404);
    expect((await device(ask, { secret: "wrong" })).status).toBe(404);
    const refused = await Promise.all([`/iclock/cdata?SN=${serial}&options=all`, `/d/0000000000/iclock/cdata?SN=${serial}`, `/d/${key}/iclock/cdata?SN=NOBODY12345`, `/iclock/getrequest?SN=NOBODY12345`, `/iclock/getrequest?SN=x'%20or%201=1`, "/iclock/getrequest"].map((p) => device(p)));
    // The same answer for an unknown machine and a wrong key, so nobody can test which serial numbers exist.
    for (const r of refused) { expect(r.status).toBe(403); expect(await r.text()).toBe("REFUSED"); }
    expect((await machine(g, id)).pairedAt).toBeNull();
    const ok = await device(ask);
    expect(ok.status).toBe(200);
    const t = await ok.text();
    expect(t).toMatch(new RegExp(`^GET OPTION FROM: ${serial}\n`));
    expect(t).toMatch(/\nTimeZone=5\n/); expect(t).toMatch(/\nRealtime=1\n/); expect(t).toMatch(/\nDelay=30\n/); expect(t).toMatch(/\nTransFlag=110010100000\n/);
    expect((await machine(g, id))).toMatchObject({ online: true });
    expect((await machine(g, id)).pairedAt).not.toBeNull();
    expect((await device(`/d/${key}/iclock/nonsense?SN=${serial}`)).status).toBe(404);
    expect(await (await device(`/d/${key}/iclock/ping?SN=${serial}`)).text()).toBe("OK");
  });
  it("answers the .aspx names some brands use", async () => {
    const { fake } = await addMachine(g, { aspx: true });
    expect((await fake.start()).status).toBe(200);
    expect(fake.registered).toBe(true);
    await fake.poll();
  });
  it("stops answering a machine that is off, removed, or on another address when locked", async () => {
    const { id, fake } = await addMachine(g);
    await fake.start();
    await g.owner.ok("PATCH", `/api/devices/${id}`, { active: false });
    await expect(fake.poll()).rejects.toThrow(/403/);
    await g.owner.ok("PATCH", `/api/devices/${id}`, { active: true, lockIp: true });
    await fake.poll();
    fake.o.ip = "198.51.100.77";
    await expect(fake.poll()).rejects.toThrow(/403/);
    fake.o.ip = "203.0.113.5";
    await g.owner.ok("POST", `/api/devices/${id}/action`, { action: "newKey" });
    await expect(fake.poll()).rejects.toThrow(/403/);
    await g.owner.ok("POST", `/api/devices/${id}/action`, { action: "remove" });
    expect(await machine(g, id)).toBeUndefined();
  });
  it("takes machines without the gateway only when DOOR_DIRECT is on", () => {
    const h = (o: Record<string, string>) => new Headers(o);
    expect(doorCaller(h({ "x-forwarded-for": "198.51.100.4" }))).toBeNull();
    // Without the secret, a caller can't choose the address we write down.
    process.env.DOOR_DIRECT = "1";
    expect(doorCaller(h({ "x-forwarded-for": "198.51.100.4, 10.0.0.1", "x-device-ip": "1.1.1.1" }))).toEqual({ ip: "198.51.100.4" });
    delete process.env.DOOR_DIRECT;
    expect(doorCaller(h({ "x-gateway-secret": SECRET(), "x-device-ip": "<script>" }))).toEqual({ ip: "unknown" });
  });
  it("limits what it reads", async () => {
    const { serial, key, fake } = await addMachine(g);
    await fake.start();
    const big = "x".repeat(4_100_000);
    expect((await device(`/d/${key}/iclock/cdata?SN=${serial}&table=ATTLOG`, { method: "POST", body: big })).status).toBe(413);
    // Pictures and fingerprints aren't read or kept, and the machine isn't told to try again.
    expect(await (await device(`/d/${key}/iclock/cdata?SN=${serial}&table=ATTPHOTO`, { method: "POST", body: big })).text()).toBe("OK");
    expect(await (await device(`/d/${key}/iclock/cdata?SN=${serial}&table=BIODATA`, { method: "POST", body: "Pin=1\tTmp=secret" })).text()).toBe("OK");
  });
});

describe("a gym's month at the door", () => {
  it("follows fees, grace, freezes, passes, names and people leaving, by itself", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Month");
    const { id, fake } = await addMachine(g);
    const paid = await addMember(g, { code: 1001, name: "Paid Person", due: "2027-01-10" });
    const late = await addMember(g, { code: 1002, name: "Late Person", due: "2026-12-10" });
    const edge = await addMember(g, { code: 1003, name: "Edge Person", due: "2026-12-19" }); // third and last day of grace
    await fake.start(); await fake.settle();
    expect([...fake.users].map(([p, u]) => [p, u.name, u.group])).toEqual(expect.arrayContaining([[1001, "Paid Person", 1], [1002, "Late Person", 2], [1003, "Edge Person", 1]]));
    expect(await machine(g, id)).toMatchObject({ members: 3, paused: 1, waiting: 0, failing: 0, alert: null });
    for (const n of [1001, 1002, 1003]) fake.enrol(n);
    expect([fake.scan(1001), fake.scan(1002), fake.scan(1003)]).toEqual([true, false, true]);

    // Midnight in Lahore, not in London, ends the grace period. Nobody touches anything.
    await clock("2026-12-22T18:59:00Z"); await fake.settle();
    expect(fake.users.get(1003)!.group).toBe(1);
    await clock("2026-12-22T19:01:00Z");
    expect(await fake.poll()).toBe(1);
    expect(fake.scan(1003)).toBe(false);
    expect(fake.users.get(1003)!.fingers).toBe(1); // the fingerprint stayed

    // Paid: in again at the next poll.
    await pay(edge, "2027-01-19"); await fake.settle();
    expect(fake.scan(1003)).toBe(true);

    // A 24-hour pass ends by itself.
    await edit(late, { override_until: new Date(Date.parse(at) + 86_400_000) });
    await fake.settle(); expect(fake.scan(1002)).toBe(true);
    await later(23 * 60); await fake.settle(); expect(fake.scan(1002)).toBe(true);
    await later(62); await fake.settle(); expect(fake.scan(1002)).toBe(false);

    // Frozen for two days, then open again.
    await edit(paid, { frozen_from: "2026-12-24", frozen_until: "2026-12-25" });
    await clock("2026-12-24T06:00:00Z"); await fake.settle(); expect(fake.scan(1001)).toBe(false);
    await clock("2026-12-25T19:30:00Z"); await fake.settle(); expect(fake.scan(1001)).toBe(true);

    // Renamed, and gone. Coming back means enrolling again.
    await edit(paid, { name: "New Name" });
    await edit(edge, { archived_at: new Date() });
    await fake.settle();
    expect(fake.users.get(1001)).toMatchObject({ name: "New Name", group: 1, fingers: 1 });
    expect(fake.users.has(1003)).toBe(false);
    const before = fake.received.length;
    await fake.settle(); await later(60); await fake.settle();
    expect(fake.received.length).toBe(before); // nothing left to say
  });

  it("sends a big gym in small steps", async () => {
    const g = await newGym("Big");
    const { fake } = await addMachine(g);
    await sql()`insert into gymdost.members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) select ${g.gymId}, 1000 + n, 'M ' || n, ${g.planId}, '2026-01-01', current_date + case when n % 5 = 0 then -20 else 20 end, 1 from generate_series(1, 55) n`;
    await fake.start();
    expect(await fake.poll()).toBe(20);
    // The paused ones go first: they are the ones who shouldn't get in.
    expect(fake.received.filter((c) => c.includes("Grp=2")).length).toBe(11);
    await fake.settle();
    expect(fake.users.size).toBe(55);
  });

  it("two polls at once never send the same change twice", async () => {
    const g = await newGym("Races");
    const { fake, serial, key } = await addMachine(g);
    for (let i = 1; i <= 8; i++) await addMember(g, { code: 1000 + i, due: "2099-01-01" });
    await fake.start();
    const got = await Promise.all(Array.from({ length: 6 }, () => device(`/d/${key}/iclock/getrequest?SN=${serial}`).then((r) => r.text())));
    expect(got.join("\n").match(/^C:/gm)?.length).toBe(8);
  });
});

describe("when something goes wrong at the machine", () => {
  it("tries again after no answer, with what is true by then", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Silent"); const { id, fake } = await addMachine(g);
    const m = await addMember(g, { code: 1001, due: "2026-12-01" });
    await fake.start(); fake.o.silent = true;
    expect(await fake.poll()).toBe(1);
    expect(await fake.poll()).toBe(0); // still waiting for the answer
    await pay(m, "2027-01-01"); await later(3);
    fake.o.silent = false;
    expect(await fake.poll()).toBe(1);
    expect(fake.received.at(-1)).toContain("Grp=1"); // not the old pause
    expect(await machine(g, id)).toMatchObject({ members: 1, paused: 0, waiting: 0 });
  });
  it("shows a change the machine refuses, slows down, and still lets a payment through at once", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Refuses"); const { id, fake } = await addMachine(g);
    const m = await addMember(g, { code: 1001, name: "Late", due: "2026-12-01" });
    await fake.start(); fake.o.refuse = (c) => (c.includes("Grp=2") ? -1002 : null);
    for (let i = 0; i < 6; i++) await fake.poll();
    expect(fake.received.length).toBe(3);
    expect(await machine(g, id)).toMatchObject({ failing: 1, failCode: -1002, waiting: 1, paused: 0 });
    await later(1); expect(await fake.poll()).toBe(0);
    await later(5); expect(await fake.poll()).toBe(1);
    await pay(m, "2027-01-01");
    expect(await fake.poll()).toBe(1);
    expect(await machine(g, id)).toMatchObject({ failing: 0, waiting: 0, members: 1 });
  });
  it("fills the machine again after a reset, and says so", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Reset"); const { id, fake } = await addMachine(g);
    for (const c of [1001, 1002, 1003]) await addMember(g, { code: c, due: "2027-01-01" });
    await fake.start(); await fake.settle();
    fake.reset(); await fake.poll(); await fake.settle();
    expect(fake.users.size).toBe(3);
    expect((await machine(g, id)).alert).toMatch(/0 people but should have 3/);
    // A machine that always reports a low number doesn't make us send everything for ever.
    fake.info = () => "Fake,1,0,0,x,10"; const n = fake.received.length;
    for (let i = 0; i < 5; i++) await fake.poll();
    expect(fake.received.length).toBe(n);
  });
  it("puts back somebody deleted at the machine's own menu, and notices a pause that didn't stick", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Menu"); const { id, fake, serial, key } = await addMachine(g, { ignoresGroups: true });
    await addMember(g, { code: 1001, name: "Gone", due: "2027-01-01" }); await addMember(g, { code: 1002, name: "Late", due: "2026-12-01" });
    await fake.start(); await fake.settle();
    fake.users.delete(1001);
    await device(`/d/${key}/iclock/cdata?SN=${serial}&table=OPERLOG&OpStamp=7`, { method: "POST", body: "OPLOG 9 0 2026-12-22 15:00:30 1001 0 0 0" });
    await fake.settle();
    expect(fake.users.has(1001)).toBe(true);
    await g.owner.ok("POST", `/api/devices/${id}/action`, { action: "dismiss" });
    await later(20);
    const r = await device(`/d/${key}/iclock/cdata?SN=${serial}&table=OPERLOG&OpStamp=8`, { method: "POST", body: "USER PIN=1002\tName=Late\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000\nUSER PIN=1001\tName=Gone\tPri=14\tGrp=1" });
    expect(await r.text()).toBe("OK: 2");
    expect((await machine(g, id)).alert).toMatch(/shows Late in another access group/);
    await fake.poll();
    expect(fake.received.at(-1)).toMatch(/PIN=1002\t.*Grp=2/);
    expect(await (await device(`/d/${key}/iclock/cdata?SN=${serial}&options=all`)).text()).toContain("OPERLOGStamp=8");
  });
  it("sync everything again sends everybody once more", async () => {
    const g = await newGym("Again"); const { id, fake } = await addMachine(g);
    await addMember(g, { code: 1001, due: "2099-01-01" }); await fake.start(); await fake.settle();
    const n = fake.received.length;
    await g.owner.ok("POST", `/api/devices/${id}/action`, { action: "sync" });
    await fake.settle();
    expect(fake.received.length).toBe(n + 1);
  });
  it("another way of pausing is written for everyone", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Delete way"); const { id, fake } = await addMachine(g);
    const m = await addMember(g, { code: 1001, due: "2026-12-01" }); await addMember(g, { code: 1002, due: "2027-01-01" });
    await fake.start(); await fake.settle(); fake.enrol(1001); fake.enrol(1002);
    await g.owner.ok("PATCH", `/api/devices/${id}`, { pauseMethod: "delete" });
    await fake.settle();
    expect([...fake.users.keys()]).toEqual([1002]);
    const n = fake.received.length; await later(30); await fake.settle(); expect(fake.received.length).toBe(n);
    await pay(m, "2027-01-01"); await fake.settle();
    expect(fake.users.get(1001)).toMatchObject({ group: 1, fingers: 0 }); // back, but has to enrol again
    expect((await g.owner.patch(`/api/devices/${id}`, { pauseMethod: "authorize" })).status).toBe(400);
  });
});

describe("access-control machines", () => {
  it("registers, takes door permissions away and gives them back, and reports refusals", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Access"); const { id, fake } = await addMachine(g, { kind: "access" });
    await addMember(g, { code: 1001, due: "2027-01-01" }); const late = await addMember(g, { code: 1002, due: "2026-12-01" });
    await fake.start();
    expect(fake.registered).toBe(true);
    expect(await machine(g, id)).toMatchObject({ kind: "access", pauseMethod: "authorize", model: "Stand-in access" });
    await fake.settle(); fake.enrol(1001); fake.enrol(1002);
    expect([...fake.allowed]).toEqual([1001]); expect(fake.users.size).toBe(2);
    expect([fake.scan(1001), fake.scan(1002), fake.scan(4444)]).toEqual([true, false, false]);
    await fake.poll();
    expect((await scansOf(g.gymId)).map((s) => [s.number, s.result, s.let_in]).sort((x, y) => String(x[1]).localeCompare(String(y[1])))).toEqual([[1001, "allowed", null], [1002, "blocked", false], [null, "unknown", null]]);
    await pay(late, "2027-01-01"); await fake.settle();
    expect(fake.scan(1002)).toBe(true); expect(fake.users.get(1002)!.fingers).toBe(1);
    expect((await g.owner.patch(`/api/devices/${id}`, { pauseMethod: "group" })).status).toBe(400);
    // Half of a change isn't a change: it stays open until every part worked.
    fake.o.refuse = (c) => (c.startsWith("DATA UPDATE userauthorize") ? -1002 : null);
    await g.owner.ok("POST", `/api/devices/${id}/action`, { action: "sync" });
    await fake.poll();
    expect((await machine(g, id)).waiting).toBe(2);
  });
});

describe("a machine that doesn't say what it is", () => {
  it("is corrected by what it sends, and stays so after a restart", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Guess"); const { id, serial, key } = await addMachine(g);
    const at3 = `/d/${key}/iclock/cdata?SN=${serial.toLowerCase()}&options=all&pushver=3.0.1`;
    expect(await (await device(at3)).text()).toBe("OK"); // waits for it to register as an access machine
    expect((await machine(g, id)).pauseMethod).toBe("authorize");
    await device(`/d/${key}/iclock/cdata?SN=${serial}&table=ATTLOG&Stamp=12`, { method: "POST", body: "5\t2026-12-22 15:00:00\t0\t1" });
    expect(await machine(g, id)).toMatchObject({ kind: "attendance", pauseMethod: "group" });
    expect(await (await device(at3)).text()).toMatch(/^GET OPTION FROM: /);
  });
});

describe("scans", () => {
  let g: TestGym;
  beforeAll(async () => { g = await newGym("Scans"); });
  it("stores each scan once, judged for its own moment, however late it comes", async () => {
    await clock("2026-12-20T05:00:00Z");
    const { fake } = await addMachine(g);
    await addMember(g, { code: 1001, name: "Sana", due: "2026-12-18" }); // grace ends on the 21st
    await fake.start(); await fake.settle(); fake.enrol(1001);
    fake.o.now = () => new Date(at);
    fake.online = false; // the internet is gone for two days
    await clock("2026-12-21T14:00:00Z"); fake.scan(1001);
    await clock("2026-12-22T14:00:00Z"); fake.scan(1001); // the machine doesn't know yet
    await clock("2026-12-22T15:00:00Z"); fake.online = true;
    const waiting = [...fake.queue];
    await fake.upload(); fake.queue = waiting; await fake.upload(); // sent twice: the first "OK" got lost
    expect((await scansOf(g.gymId)).map((s) => [s.at.toISOString(), s.result, s.reason, s.let_in, s.method])).toEqual([
      ["2026-12-21T14:00:00.000Z", "allowed", null, null, "fingerprint"],
      ["2026-12-22T14:00:00.000Z", "blocked", "Fee overdue beyond grace period", true, "fingerprint"], // and we say the door may have opened
    ]);
    const day = await g.owner.ok("GET", "/api/checkins?date=2026-12-22");
    expect(day.counts).toMatchObject({ people: 0, blocked: 1 });
    await fake.settle();
    expect(fake.scan(1001)).toBe(false); await fake.upload();
    expect((await scansOf(g.gymId)).at(-1)).toMatchObject({ result: "blocked", let_in: false });
  });
  it("keeps unknown numbers, ignores history from before the machine was added, and survives rubbish", async () => {
    await clock("2026-12-22T10:00:00Z");
    const b = await newGym("Unknowns"); const { id, serial, key, fake } = await addMachine(b); await fake.start();
    const post = (body: string, stamp = "55") => device(`/d/${key}/iclock/cdata?SN=${serial}&table=ATTLOG&Stamp=${stamp}`, { method: "POST", body }).then((r) => r.text());
    expect(await post("77\t2026-12-22 15:00:01\t0\t1\t0\n1001\t2025-05-05 10:00:00\t0\t1\t0\n\0\0\nx\ty\tz\n'; drop table members;--\t2026-12-22 15:00:02\t0\t1\n")).toBe("OK: 4");
    expect((await scansOf(b.gymId)).map((s) => [s.code, s.result])).toEqual([["77", "unknown"], ["?droptablemembers--", "unknown"]]);
    expect(await (await device(`/d/${key}/iclock/cdata?SN=${serial}&options=all`)).text()).toContain("ATTLOGStamp=55");
    await post("78\t2031-01-01 00:00:00\t0\t1", "evil\nStamp=1");
    expect((await machine(b, id)).alert).toMatch(/clock is wrong/);
    const late = (await scansOf(b.gymId)).find((s) => s.code === "78")!; // stored with the time it arrived
    expect(Math.abs(late.at.getTime() - Date.parse(at))).toBeLessThan(60_000);
    expect(await (await device(`/d/${key}/iclock/cdata?SN=${serial}&options=all`)).text()).toContain("ATTLOGStamp=55");
  });
  it("takes a day's worth of scans in one go", async () => {
    await clock("2026-12-22T10:00:00Z");
    const b = await newGym("Many"); const { serial, key, fake } = await addMachine(b); await fake.start();
    await addMember(b, { code: 1001, due: "2027-01-01" });
    await clock("2026-12-23T10:00:00Z");
    const body = Array.from({ length: 5000 }, (_, i) => `1001\t2026-12-23 ${String(Math.floor(i / 3600)).padStart(2, "0")}:${String(Math.floor(i / 60) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}\t0\t1\t0`).join("\n");
    expect(await (await device(`/d/${key}/iclock/cdata?SN=${serial}&table=ATTLOG&Stamp=1`, { method: "POST", body })).text()).toBe("OK: 5000");
    expect((await scansOf(b.gymId)).length).toBe(5000);
  });
});

describe("one gym's machine and another gym", () => {
  let a: TestGym, b: TestGym;
  beforeAll(async () => { a = await newGym("Gym A"); b = await newGym("Gym B"); });
  it("never learns about or changes the other gym", async () => {
    await clock("2026-12-22T10:00:00Z");
    const ma = await addMachine(a), mb = await addMachine(b);
    await addMember(a, { code: 1001, name: "Person of A", due: "2027-01-01" });
    const bm = await addMember(b, { code: 1001, name: "Person of B", due: "2026-12-01" });
    await addMember(b, { code: 1002, name: "Only in B", due: "2027-01-01" });
    await ma.fake.start(); await mb.fake.start();
    await ma.fake.settle();
    expect(ma.fake.received.join("\n")).toContain("Person of A"); expect(ma.fake.received.join("\n")).not.toMatch(/of B|in B|1002/);
    // B's commands go out; A's machine tries to answer them.
    const t = await (await device(`/d/${mb.key}/iclock/getrequest?SN=${mb.serial}`)).text();
    const ids = [...t.matchAll(/^C:(\d+):/gm)].map((m) => m[1]);
    expect(ids.length).toBe(2);
    await device(`/d/${ma.key}/iclock/devicecmd?SN=${ma.serial}`, { method: "POST", body: ids.map((i) => `ID=${i}&Return=0&CMD=DATA`).join("\n") });
    expect((await sql()`select status from gymdost.device_commands where id in ${sql()(ids)}`).map((r) => r.status)).toEqual(["sent", "sent"]);
    expect(await sql()`select 1 from gymdost.device_members where gym_id = ${b.gymId}`).toHaveLength(0);
    // A scan of number 1001 on A's machine is A's 1001.
    await device(`/d/${ma.key}/iclock/cdata?SN=${ma.serial}&table=ATTLOG`, { method: "POST", body: "1001\t2026-12-22 15:00:00\t0\t1\n1002\t2026-12-22 15:00:01\t0\t1" });
    expect((await scansOf(b.gymId)).length).toBe(0);
    expect((await scansOf(a.gymId)).map((s) => s.result)).toEqual(["allowed", "unknown"]);
    // A's key doesn't open B's machine, and the other way round.
    expect((await device(`/d/${ma.key}/iclock/getrequest?SN=${mb.serial}`)).status).toBe(403);
    // The people can't reach across either.
    for (const r of [await a.owner.patch(`/api/devices/${mb.id}`, { name: "Mine" }), await a.owner.post(`/api/devices/${mb.id}/action`, { action: "sync" }), await a.owner.post(`/api/devices/${mb.id}/action`, { action: "remove" }), await a.owner.post("/api/checkins", { memberId: bm })]) expect(r.status).toBe(404);
    expect((await a.owner.ok("GET", "/api/devices")).map((d: any) => d.id)).not.toContain(mb.id);
    expect((await a.owner.ok("GET", "/api/checkins")).items.every((i: any) => i.memberName !== "Person of B")).toBe(true);
    await expect(sql().begin(async (tx) => {
      const [u] = await tx`select user_id from gymdost.staff where gym_id = ${a.gymId} and role = 'owner'`;
      await tx`select set_config('search_path','gymdost, pg_temp',true), set_config('app.user_id', ${u.user_id}, true), set_config('app.gym_id', ${a.gymId}, true)`;
      await tx`set local role gymdost_app`;
      await tx`select forget_device(${mb.id})`;
    })).rejects.toThrow(/not your machine/);
  });
  it("typing in another gym's serial number gets nothing", async () => {
    const serial = newSerial();
    // B guesses the serial number of a machine A is about to connect.
    const guess = await addMachine(b, { serial });
    await b.owner.ok("PATCH", `/api/devices/${guess.id}`, { keyRequired: false });
    const early = new FakeDevice({ url: BASE(), serial, secret: SECRET(), ip: "203.0.113.9" }); // A's machine, not set up fully
    await addMember(b, { code: 1010, name: "Never for A", due: "2099-01-01" });
    expect((await early.call("GET", "getrequest")).text).toBe("OK");
    expect((await early.call("POST", "cdata", { table: "ATTLOG" }, "5\t2026-12-22 15:00:00\t0\t1")).status).toBe(503); // kept on the machine
    // B isn't on the same internet connection as the machine, so B can't claim it.
    expect((await b.owner.post(`/api/devices/${guess.id}/action`, { action: "confirm" })).error?.code).toBe("other_network");
    // A adds it and connects it with A's key: now it is A's.
    const real = await addMachine(a, { serial });
    await real.fake.start();
    expect((await machine(a, real.id)).pairedAt).not.toBeNull();
    expect(await machine(b, guess.id)).toBeUndefined();
    expect((await b.owner.post("/api/devices", { serial, name: "x" })).error?.code).toBe("taken");
    // After A removes it, the next owner of the machine can use it.
    await a.owner.ok("POST", `/api/devices/${real.id}/action`, { action: "remove" });
    expect((await b.owner.post("/api/devices", { serial, name: "x" })).status).toBe(200);
  });
});

describe("machines without a key, and copies", () => {
  it("connect after somebody on the same internet confirms, and a copy elsewhere is flagged", async () => {
    await clock("2026-12-22T10:00:00Z");
    const g = await newGym("Keyless"); const serial = newSerial(); const { id } = await addMachine(g, { serial });
    await g.owner.ok("PATCH", `/api/devices/${id}`, { keyRequired: false });
    await addMember(g, { code: 1001, name: "Secret Name", due: "2027-01-01" });
    const d = new FakeDevice({ url: BASE(), serial, secret: SECRET(), ip: "198.51.100.1" });
    expect((await g.owner.post(`/api/devices/${id}/action`, { action: "confirm" })).error?.code).toBe("not_seen");
    expect(await (await d.call("GET", "getrequest")).text).toBe("OK");
    const confirm = (ip: string) => g.owner.call("POST", `/api/devices/${id}/action`, { action: "confirm" }, { "x-forwarded-for": ip });
    expect((await confirm("198.51.100.2")).error?.code).toBe("other_network");
    expect((await confirm("198.51.100.1")).status).toBe(200);
    await d.start(); await d.settle();
    expect(d.users.get(1001)?.name).toBe("Secret Name");
    const copy = new FakeDevice({ url: BASE(), serial, secret: SECRET(), ip: "192.0.2.66" });
    await copy.poll();
    expect((await machine(g, id)).alert).toMatch(/another internet address/);
    await d.poll();
    expect((await machine(g, id)).alert).toMatch(/Two places/);
    const lines = await sql()`select action from gymdost.audit where gym_id = ${g.gymId} and actor = 'Door machine'`;
    expect(lines.length).toBe(1); // flagged once, not at every poll
    await g.owner.ok("PATCH", `/api/devices/${id}`, { keyRequired: true });
    await expect(copy.poll()).rejects.toThrow(/403/);
  });
});

describe("who may change machines", () => {
  it("is the owner and the manager", async () => {
    const g = await newGym("Roles"); const { id } = await addMachine(g);
    const [manager, desk, trainer] = [await g.staff("manager"), await g.staff("receptionist"), await g.staff("trainer")];
    for (const c of [desk, trainer]) {
      expect((await c.post("/api/devices", { serial: newSerial(), name: "x" })).status).toBe(403);
      expect((await c.patch(`/api/devices/${id}`, { name: "x" })).status).toBe(403);
      expect((await c.post(`/api/devices/${id}/action`, { action: "sync" })).status).toBe(403);
    }
    expect((await trainer.get("/api/devices")).status).toBe(403);
    const [seen] = await desk.ok("GET", "/api/devices");
    expect(seen.name).toBe("Main door");
    expect(JSON.stringify(seen)).not.toMatch(/address|doorKey|lastIp/); // the key is for the people who set it up
    await manager.ok("PATCH", `/api/devices/${id}`, { name: "Back door", pauseGroup: 9 });
    expect(await machine(g, id)).toMatchObject({ name: "Back door", pauseGroup: 9 });
    expect((await manager.patch(`/api/devices/${id}`, { pauseGroup: 1 })).status).toBe(422);
    expect((await manager.patch(`/api/devices/${id}`, { gymId: "x" })).status).toBe(422);
    expect((await manager.post("/api/devices", { serial: "a b!" })).status).toBeGreaterThanOrEqual(400);
    const serial = newSerial();
    const both = await Promise.all([manager.post("/api/devices", { serial, name: "One" }), g.owner.post("/api/devices", { serial, name: "Two" })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await new Client().get("/api/devices")).status).toBe(401);
  });
});
