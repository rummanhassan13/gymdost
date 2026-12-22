import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newGym, sql, type TestGym } from "./helpers/client";

/** Runs statements exactly as the app does for a signed-in person, straight at the database. */
const db = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
const as = <T>(userId: string, gymId: string, fn: (tx: postgres.TransactionSql) => Promise<T>) => db.begin(async (tx) => {
  await tx`select set_config('search_path', 'gymdost, pg_temp', true), set_config('app.user_id', ${userId}, true), set_config('app.gym_id', ${gymId}, true)`;
  await tx`set local role gymdost_app`;
  return fn(tx);
});

describe("separate gyms, enforced by the database", () => {
  let a: TestGym, b: TestGym, ua: string, ub: string, memberB: string;
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    a = await newGym("Tenant A"); b = await newGym("Tenant B");
    [{ user_id: ua }] = await sql()`select user_id from gymdost.staff where gym_id = ${a.gymId}` as any;
    [{ user_id: ub }] = await sql()`select user_id from gymdost.staff where gym_id = ${b.gymId}` as any;
    [{ id: memberB }] = await as(ub, b.gymId, (tx) => tx`insert into members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) values (${b.gymId}, 1001, 'B Member', ${b.planId}, '2026-01-01', '2026-01-01', 1) returning id`) as any;
    for (const role of ["manager", "receptionist", "trainer"] as const) {
      await a.staff(role);
      ids[role] = (await sql()`select user_id from gymdost.staff where gym_id = ${a.gymId} and role = ${role}`)[0].user_id;
    }
  });
  afterAll(() => db.end());

  it("covers every table: row security is on, and the app role can't touch sign-in tables", async () => {
    const off = await sql()`select relname from pg_class where relnamespace = 'gymdost'::regnamespace and relkind = 'r' and not relrowsecurity`;
    expect(off.map((r) => r.relname)).toEqual([]);
    for (const t of ["users", "sessions", "auth_tokens", "rate_limits", "leads", "job_runs", "counters"]) await expect(as(ua, a.gymId, (tx) => tx`select * from ${tx(t)} limit 1`)).rejects.toThrow(/permission denied/);
  });
  it("shows gym A nothing from gym B in any table", async () => {
    const tables = await sql()`select c.table_name from information_schema.columns c join information_schema.role_table_grants g on g.table_schema = c.table_schema and g.table_name = c.table_name and g.grantee = 'gymdost_app' and g.privilege_type = 'SELECT' where c.table_schema = 'gymdost' and c.column_name = 'gym_id'`;
    expect(tables.length).toBeGreaterThan(15);
    for (const { table_name: t } of tables) {
      const [{ n }] = await as(ua, a.gymId, (tx) => tx`select count(*)::int as n from ${tx(t)} where gym_id <> ${a.gymId}`) as any;
      expect(n, t).toBe(0);
      const [{ m }] = await as(ua, b.gymId, (tx) => tx`select count(*)::int as m from ${tx(t)}`) as any; // claims gym B without working there
      expect(m, `${t} when claiming the other gym`).toBe(0);
    }
  });
  it("can't change, add to or point at gym B's records", async () => {
    expect((await as(ua, a.gymId, (tx) => tx`update members set name = 'stolen' where id = ${memberB} returning id`)).length).toBe(0);
    await expect(as(ua, a.gymId, (tx) => tx`insert into plans (gym_id, name, price) values (${b.gymId}, 'x', 1)`)).rejects.toThrow(/row-level security/);
    await expect(as(ua, a.gymId, (tx) => tx`insert into members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) values (${a.gymId}, 1, 'x', ${b.planId}, '2026-01-01', '2026-01-01', 1)`)).rejects.toThrow(/foreign key/);
    await expect(as(ua, a.gymId, (tx) => tx`select next_number(${b.gymId}, 'member')`)).rejects.toThrow(/wrong gym/);
  });
  it("applies role limits in the database too", async () => {
    const [m] = await as(ids.receptionist, a.gymId, (tx) => tx`insert into members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) values (${a.gymId}, 1001, 'A Member', ${a.planId}, '2026-01-01', '2026-01-01', 1) returning id`) as any;
    await expect(as(ids.receptionist, a.gymId, (tx) => tx`update members set due_date = '2030-01-01' where id = ${m.id}`)).rejects.toThrow(/owner or manager/);
    await expect(as(ids.receptionist, a.gymId, (tx) => tx`insert into plans (gym_id, name, price) values (${a.gymId}, 'cheap', 1)`)).rejects.toThrow(/row-level security/);
    expect((await as(ids.manager, a.gymId, (tx) => tx`update gyms set raast_id = 'mine' returning id`)).length).toBe(0);
    expect((await as(ids.receptionist, a.gymId, (tx) => tx`select * from audit`)).length).toBe(0);
    expect((await as(ids.trainer, a.gymId, (tx) => tx`select * from members`)).length).toBe(0); // not their client
    expect((await as(ids.trainer, a.gymId, (tx) => tx`select * from payments`)).length).toBe(0);
  });
});
