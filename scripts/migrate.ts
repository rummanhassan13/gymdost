/** Applies db/migrations in order, once each. Usage: DATABASE_URL=... npm run db:migrate */
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import postgres from "postgres";

/**
 * The address for setting the database up. Supabase gives two that differ only in the port: 6543 for the running app and
 * 5432 for set-up work like this, so DATABASE_URL alone is enough there.
 */
export function setupUrl(e: Record<string, string | undefined> = process.env) {
  if (e.MIGRATION_DATABASE_URL) return e.MIGRATION_DATABASE_URL;
  return e.DATABASE_URL?.replace(/(\.pooler\.supabase\.com):6543(?=\/)/, "$1:5432");
}

export async function migrate(url: string, log: (s: string) => void = console.log) {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql`create schema if not exists gymdost`;
    await sql`create table if not exists gymdost.applied_migrations (name text primary key, sha text not null, at timestamptz not null default now())`;
    await sql`alter table gymdost.applied_migrations enable row level security`;
    const dir = path.join(process.cwd(), "db/migrations");
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const body = readFileSync(path.join(dir, name), "utf8");
      const sha = createHash("sha256").update(body).digest("hex");
      const [done] = await sql`select sha from gymdost.applied_migrations where name = ${name}`;
      if (done) {
        if (done.sha !== sha) throw new Error(`${name} changed after it was applied. Add a new migration instead.`);
        continue;
      }
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into gymdost.applied_migrations (name, sha) values (${name}, ${sha})`;
      });
      log(`applied ${name}`);
    }
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const url = setupUrl();
  if (!url) throw new Error("Set DATABASE_URL");
  migrate(url).then(() => console.log("database is up to date"), (e) => { console.error(e.message); process.exit(1); });
}
