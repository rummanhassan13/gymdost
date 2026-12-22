import "server-only";
import postgres from "postgres";
import { clockMoved, now } from "./clock";
import { env } from "./env";

/* Dates stay "YYYY-MM-DD" strings and timestamps ISO strings, so no time zone slips in through the driver. */
const asText = (oid: number) => ({ to: oid, from: [oid], serialize: (v: string) => v, parse: (v: string) => v });

function connect() {
  return postgres(env.databaseUrl, {
    max: env.dbPool,
    prepare: false, // required by Supabase's transaction pooler
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
    transform: { undefined: null, column: { from: postgres.toCamel, to: postgres.fromCamel } },
    types: {
      date: asText(1082),
      time: { ...asText(1083), parse: (v: string) => v.slice(0, 5) },
      timestamptz: { to: 1184, from: [1184], serialize: (v: Date | string) => (v instanceof Date ? v.toISOString() : v), parse: (v: string) => new Date(v).toISOString() },
      numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: Number },
      bigint: { to: 20, from: [20], serialize: (v: number) => String(v), parse: Number },
    },
  });
}

type Sql = ReturnType<typeof connect>;
export type Tx = Parameters<Parameters<Sql["begin"]>[1]>[0];

const g = globalThis as unknown as { __gdSql?: Sql };
export const pool = () => (g.__gdSql ??= connect());

async function setup(tx: Tx, vars: Record<string, string>) {
  const all: Record<string, string> = { search_path: "gymdost, pg_temp", ...vars };
  if (clockMoved()) all["app.now"] = now().toISOString();
  for (const [k, v] of Object.entries(all)) await tx`select set_config(${k}, ${v}, true)`;
}

/** Full access: only for sign-in, sign-up, the clock, webhooks, door devices and the platform admin area. */
export function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return pool().begin(async (tx) => {
    await setup(tx, {});
    return fn(tx);
  }) as Promise<T>;
}

/** Everything a signed-in person does. The database itself limits this to one gym and that person's role. */
export function withGym<T>(who: { userId: string; gymId: string }, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return pool().begin(async (tx) => {
    await setup(tx, { "app.user_id": who.userId, "app.gym_id": who.gymId });
    await tx`set local role gymdost_app`;
    return fn(tx);
  }) as Promise<T>;
}
