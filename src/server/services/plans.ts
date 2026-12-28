import "server-only";
import type { Plan } from "@/lib/types";
import { audit } from "../audit";
import type { Tx } from "../db";
import { AppError, notFound } from "../errors";
import type { Actor } from "./members";

/** Every plan, retired ones last, with how many current members are on it. */
export async function listPlans(tx: Tx): Promise<Plan[]> {
  return (await tx`
    select p.id, p.name, p.price, p.months, p.active, p.sort, coalesce(n.members, 0) as members
    from plans p left join (select plan_id, count(*)::int as members from members where archived_at is null group by plan_id) n on n.plan_id = p.id
    order by p.active desc, p.sort, p.created_at`) as unknown as Plan[];
}

export interface PlanInput { name: string; price: number; months: number }
const rupees = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;
const every = (months: number) => (months === 1 ? "every month" : `every ${months} months`);
const sameName = (e: any): never => {
  if (e.code === "23505") throw new AppError("duplicate_plan", "You already have a plan with this name.", 409);
  throw e;
};

export async function createPlan(c: Actor, p: PlanInput): Promise<{ id: string }> {
  const [r] = await c.tx`insert into plans (gym_id, name, price, months, sort)
    values (${c.gymId}, ${p.name}, ${p.price}, ${p.months}, (select coalesce(max(sort), -1) + 1 from plans where gym_id = ${c.gymId})) returning id`.catch(sameName);
  await audit(c, "Added plan", `${p.name} · ${rupees(p.price)} ${every(p.months)}`, "plan", r.id);
  return { id: r.id };
}

/** A new price or length counts from each member's next fee. Payments keep the fee they were made at. */
export async function updatePlan(c: Actor, id: string, p: Partial<PlanInput & { active: boolean }>) {
  // All of the gym's plans, always in the same order: two people retiring the last two plans wait for each other.
  const all = await c.tx`select * from plans where gym_id = ${c.gymId} order by id for update`;
  const old = all.find((x) => x.id === id);
  if (!old) throw notFound("Plan");
  if (p.active === false && old.active && all.filter((x) => x.active).length === 1) throw new AppError("last_plan", "This is your only plan. Add another one before you retire it.", 409);
  const set: Record<string, any> = {};
  const said: string[] = [];
  if (p.name !== undefined && p.name !== old.name) { set.name = p.name; said.push(`name was ${old.name}`); }
  if (p.price !== undefined && p.price !== old.price) { set.price = p.price; said.push(`${rupees(old.price)} → ${rupees(p.price)}`); }
  if (p.months !== undefined && p.months !== old.months) { set.months = p.months; said.push(`${every(old.months)} → ${every(p.months)}`); }
  if (p.active !== undefined && p.active !== old.active) set.active = p.active;
  if (!Object.keys(set).length) return;
  await c.tx`update plans set ${c.tx(set)} where id = ${id}`.catch(sameName);
  await audit(c, set.active === false ? "Retired plan" : set.active ? "Brought plan back" : "Changed plan", [p.name ?? old.name, ...said].join(" · "), "plan", id);
}
