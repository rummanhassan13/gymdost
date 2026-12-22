/** Applies db/migrations in order, once each. Usage: DATABASE_URL=... npm run db:migrate */
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import postgres from "postgres";

export async function migrate(url: string, log: (s: string) => void = console.log) {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql`create table if not exists public.gymdost_migrations (name text primary key, sha text not null, at timestamptz not null default now())`;
    // Supabase exposes "public" through its Data API, so keep the bookkeeping table closed.
    await sql`alter table public.gymdost_migrations enable row level security`;
    const dir = path.join(process.cwd(), "db/migrations");
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const body = readFileSync(path.join(dir, name), "utf8");
      const sha = createHash("sha256").update(body).digest("hex");
      const [done] = await sql`select sha from public.gymdost_migrations where name = ${name}`;
      if (done) {
        if (done.sha !== sha) throw new Error(`${name} changed after it was applied. Add a new migration instead.`);
        continue;
      }
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into public.gymdost_migrations (name, sha) values (${name}, ${sha})`;
      });
      log(`applied ${name}`);
    }
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL");
  migrate(url).then(() => console.log("database is up to date"), (e) => { console.error(e.message); process.exit(1); });
}
