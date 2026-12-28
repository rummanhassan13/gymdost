import { zonedInstant } from "../../src/lib/dates";
import type { Lang, PayMethod } from "../../src/lib/types";
import { setTestNow } from "../../src/server/clock";
import { withSystem } from "../../src/server/db";
import type { Actor } from "../../src/server/services/members";
import { recordPayment } from "../../src/server/services/payments";
import { BASE, newPhone, setClock, sql, type TestGym } from "./client";

export const TZ = "Asia/Karachi";
/** Moves the clock of the app and of this test to a wall-clock moment. */
export async function clock(date: string | null, time = "10:05", tz = TZ) {
  const at = date ? zonedInstant(date, time, tz) : null;
  setTestNow(at);
  await setClock(at?.toISOString() ?? null);
}
export async function tick(job: "reminders" | "summary") {
  const r = await fetch(`${BASE()}/api/jobs/tick?job=${job}`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } });
  if (!r.ok) throw new Error(`tick ${r.status} ${await r.text()}`);
  return (await r.json())[job];
}

export const phoneOf = () => `+92${newPhone().slice(1)}`;
let code = 1000;
export async function addMember(g: TestGym, m: { name: string; due: string; optIn?: boolean; phone?: string | null; lang?: Lang; anchor?: number; frozen?: [string, string]; archived?: boolean; credit?: number; price?: number }) {
  const [r] = await sql()`insert into gymdost.members (gym_id, code, name, phone, plan_id, join_date, due_date, anchor_day, opt_in, lang, frozen_from, frozen_until, archived_at, credit, custom_price)
    values (${g.gymId}, ${++code}, ${m.name}, ${m.phone === undefined ? phoneOf() : m.phone}, ${g.planId}, '2026-01-01', ${m.due}, ${m.anchor ?? Number(m.due.slice(8))}, ${m.optIn ?? true}, ${m.lang ?? "en"},
      ${m.frozen?.[0] ?? null}, ${m.frozen?.[1] ?? null}, ${m.archived ? "2026-01-02" : null}, ${m.credit ?? 0}, ${m.price ?? null}) returning id`;
  return r.id as string;
}
/** Does something in the gym through the real services, as the owner's desk would. */
export const inGym = <T>(g: TestGym, today: string, fn: (c: Actor) => Promise<T>) => withSystem((tx) => fn({ tx, gymId: g.gymId, actor: "Desk", today, userId: null, role: "system" }));
let ref = 0;
export const pay = (g: TestGym, today: string, memberId: string, amount = 5000, method: PayMethod = "cash") =>
  inGym(g, today, (c) => recordPayment(c, { memberId, amount, method, ref: method === "cash" ? null : `TEST-${Date.now()}-${++ref}`, source: "desk" }));
export const messagesOf = (g: TestGym) => sql()`select g.*, m.name, g.about_date::text as about from gymdost.messages g left join gymdost.members m on m.id = g.member_id where g.gym_id = ${g.gymId} order by g.created_at, m.name` as unknown as Promise<any[]>;
export const setGym = (g: TestGym, v: Record<string, unknown>) => sql()`update gymdost.gyms set ${sql()(v)} where id = ${g.gymId}`;
