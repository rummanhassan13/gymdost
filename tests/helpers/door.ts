import { FakeDevice, type FakeOptions } from "../../scripts/fake-device";
import { BASE, sql, type TestGym } from "./client";

let n = Date.now() % 1e7;
export const newSerial = () => `TST${String(n++).padStart(9, "0")}`;

/** Adds a member straight to the database. `due` is days from `today`. */
export async function addMember(g: TestGym, o: { code: number; name?: string; due: string; phone?: string | null; trainer?: string | null }) {
  const [m] = await sql()`insert into gymdost.members (gym_id, code, name, phone, plan_id, join_date, due_date, anchor_day, trainer_id)
    values (${g.gymId}, ${o.code}, ${o.name ?? `Member ${o.code}`}, ${o.phone ?? null}, ${g.planId}, '2026-01-05', ${o.due}, ${Number(o.due.slice(8))}, ${o.trainer ?? null}) returning id`;
  return m.id as string;
}
/** Registers a machine through the app and returns a stand-in that knows its address. */
export async function addMachine(g: TestGym, o: Partial<FakeOptions> & { name?: string } = {}) {
  const serial = o.serial ?? newSerial();
  const { id } = await g.owner.ok("POST", "/api/devices", { serial, name: o.name ?? "Main door" });
  const [d] = await sql()`select door_key from gymdost.devices where id = ${id}`;
  const fake = new FakeDevice({ url: `${BASE()}/d/${d.door_key}`, secret: process.env.GATEWAY_SECRET, ip: "203.0.113.5", ...o, serial });
  return { id: id as string, serial, key: d.door_key as string, fake };
}
export const machine = async (g: TestGym, id: string) => (await g.owner.ok("GET", "/api/devices")).find((d: any) => d.id === id);
export const scansOf = (gymId: string) => sql()`select k.*, m.code as number from gymdost.checkins k left join gymdost.members m on m.id = k.member_id where k.gym_id = ${gymId} order by k.at, k.code`;
