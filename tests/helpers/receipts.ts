import { readFileSync } from "node:fs";
import { idCode } from "../../src/server/crypto";
import type { InboxItem } from "../../src/lib/inbox";
import { BASE, sql, type Client, type TestGym } from "./client";

const DIR = "tests/fixtures/receipts/";
export const NOW = "2026-12-22T08:00:00Z"; // the sample receipts are dated around this day
export interface Sample { file: string; set: "tune" | "held" | "other"; truth: { amount: number; paid: string; txn: string; sender: string; to: string; method: string } | null }
export const samples = () => JSON.parse(readFileSync(DIR + "truth.json", "utf8")) as Sample[];
let salt = 0;
/** A sample picture. `again` gives exactly the same bytes as before; otherwise each call differs, as two real screenshots would. */
export const picture = (file: string, again?: string) => Buffer.concat([readFileSync(DIR + file), Buffer.from(again ?? `salt-${process.pid}-${++salt}`)]);
export function form(bytes: Uint8Array, name = "receipt.jpg", type = "image/jpeg", extra: Record<string, string> = {}) {
  const f = new FormData();
  f.append("file", new Blob([bytes as BlobPart], { type }), name);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
}
let code = 5000;
export async function addMember(g: TestGym, m: { name: string; phone?: string | null; due?: string; credit?: number; lang?: string; price?: number | null; archived?: boolean }) {
  const due = m.due ?? "2026-12-22";
  const [r] = await sql()`insert into gymdost.members (gym_id, code, name, phone, plan_id, custom_price, join_date, due_date, anchor_day, credit, lang, opt_in, archived_at)
    values (${g.gymId}, ${++code}, ${m.name}, ${m.phone ?? null}, ${g.planId}, ${m.price ?? null}, '2026-01-10', ${due}, ${Number(due.slice(8))}, ${m.credit ?? 0}, ${m.lang ?? "roman"}, true, ${m.archived ? new Date() : null}) returning id`;
  return r.id as string;
}
/** The members trigger expects the app's search path. */
export const changeMember = (id: string, v: Record<string, unknown>) => sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`update members set ${tx(v as any)} where id = ${id}`; });
export const payCode = (memberId: string) => idCode(memberId, "pay");
export async function settled(c: Client, id: string): Promise<InboxItem> {
  for (let i = 0; i < 150; i++) {
    const r = await c.ok<InboxItem>("GET", `/api/inbox/${id}`);
    if (!["waiting", "reading"].includes(r.readStatus)) return r;
    await new Promise((ok) => setTimeout(ok, 200));
  }
  throw new Error("never read");
}
export const tick = async (job: string) => (await fetch(`${BASE()}/api/jobs/tick?job=${job}`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } })).json() as Promise<any>;
