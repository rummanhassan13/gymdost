/**
 * Gives one person GymDost's admin area. There is no default admin, and this never asks for or prints a password.
 *
 *   DATABASE_URL=... APP_URL=https://... npm run make-admin -- "0300 1234567" --name "Their Name"
 *   DATABASE_URL=... npm run make-admin -- someone@example.com --remove
 *
 * A new person gets a link, valid for 24 hours, to choose a password. Anyone can sign up with a number that isn't theirs, so if
 * there is an account already, the script shows whose it seems to be and stops. Ask the person, then add --existing: they keep their password.
 * Before the admin area opens they have to turn on 2-step login.
 */
import { createHash, randomBytes } from "node:crypto";
import postgres from "postgres";
import { normalisePhone } from "../src/lib/format";

export async function makeAdmin(url: string, o: { who: string; name?: string; remove?: boolean; existing?: boolean; appUrl?: string }) {
  const v = o.who.trim().toLowerCase();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
  const phone = email ? null : normalisePhone(v);
  if (!email && !phone) throw new Error("Give an email address or a Pakistani mobile number.");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      await tx`select set_config('search_path', 'gymdost, pg_temp', true)`;
      const log = (id: string, action: string) => tx`insert into admin_log (admin_user_id, admin_name, action, detail) values (${id}, 'make-admin script', ${action}, ${email ?? phone!})`;
      let [u] = await tx`select id, name, created_at::date::text as since, password_hash is not null as has_password, is_platform_admin from users where ${email ? tx`email = ${email}` : tx`phone = ${phone}`} for update`;
      if (o.remove) {
        if (!u?.is_platform_admin) throw new Error("That person isn't an admin.");
        await tx`update users set is_platform_admin = false where id = ${u.id}`;
        await tx`update support_access set ended_at = now() where admin_user_id = ${u.id} and ended_at is null`;
        await log(u.id, "Removed an admin");
        return { message: `${u.name} is no longer an admin.` };
      }
      if (!u) {
        if (!o.name) throw new Error('There is no account with that yet. Add --name "Their Name" to make one.');
        [u] = await tx`insert into users (name, email, phone) values (${o.name}, ${email}, ${phone}) returning id, name, false as has_password, false as is_platform_admin`;
      }
      if (u.has_password && !u.is_platform_admin && !o.existing) {
        const gyms = await tx`select g.name from staff s join gyms g on g.id = s.gym_id where s.user_id = ${u.id} order by g.name`;
        throw new Error(`There is already an account with that: ${u.name}, since ${u.since}, in ${gyms.map((g) => g.name).join(", ") || "no gym"}. Nothing was changed. If you are sure it is this person's own account, run this again with --existing.`);
      }
      if (!u.is_platform_admin) {
        await tx`update users set is_platform_admin = true where id = ${u.id}`;
        await log(u.id, "Added an admin");
      }
      if (u.has_password) return { message: `${u.name} is an admin. They sign in with their usual password and turn on 2-step login.` };
      if (!o.appUrl) throw new Error("Set APP_URL, so the link to choose a password points to the right place.");
      const token = randomBytes(24).toString("base64url");
      // A gym may have typed this number before, with another name or an email of its own. None of that, nor its links, may open an admin's account.
      await tx`update users set name = ${o.name ?? u.name}, email = ${email}, phone = ${phone} where id = ${u.id}`;
      await tx`update auth_tokens set used_at = now() where user_id = ${u.id} and used_at is null`;
      await tx`insert into auth_tokens (user_id, kind, token_hash, expires_at) values (${u.id}, 'reset', ${createHash("sha256").update(token).digest("hex")}, now() + interval '24 hours')`;
      const link = `${o.appUrl.replace(/\/$/, "")}/link/${token}`;
      return { message: `${u.name} is an admin. They choose a password here within 24 hours (keep this link private):\n${link}`, link };
    });
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("make-admin.ts")) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--name");
  const name = at >= 0 ? args.splice(at, 2)[1] : undefined;
  const remove = args.includes("--remove"), existing = args.includes("--existing");
  const who = args.find((a) => !a.startsWith("--"));
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!who || !url) { console.error('Usage: DATABASE_URL=... APP_URL=... npm run make-admin -- <phone or email> [--name "Their Name"] [--existing] [--remove]'); process.exit(1); }
  makeAdmin(url, { who, name, remove, existing, appUrl: process.env.APP_URL }).then((r) => console.log(r.message), (e) => { console.error(e.message); process.exit(1); });
}
