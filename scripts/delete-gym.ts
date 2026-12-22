/**
 * Deletes one gym and everything about it, for when its owner asks. There is no way back.
 *
 *   DATABASE_URL=... npm run delete-gym -- <slug>                     shows what would go
 *   DATABASE_URL=... npm run delete-gym -- <slug> --confirm <slug>    deletes it
 *
 * Prints GymDost's own invoices for this gym first, because the accounts need them. Receipt pictures live in
 * file storage under a folder named after the gym's id: delete that folder too, as the last line says.
 */
import postgres from "postgres";

export async function deleteGym(url: string, slug: string, confirm?: string) {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      await tx`select set_config('search_path', 'gymdost, pg_temp', true)`;
      const [g] = await tx`select g.id, g.name, b.status from gyms g left join subscriptions b on b.gym_id = g.id where g.slug = ${slug} for update of g`;
      if (!g) throw new Error(`No gym with the address name "${slug}".`);
      const [n] = await tx`select (select count(*)::int from members where gym_id = ${g.id}) as members, (select count(*)::int from payments where gym_id = ${g.id}) as payments, (select count(*)::int from files where gym_id = ${g.id}) as files`;
      const invoices = await tx`select number, period_start::text, period_end::text, plan, active_members, amount, status, issued_at, paid_at, method, ref from invoices where gym_id = ${g.id} order by issued_at`;
      const out = { id: g.id as string, name: g.name as string, members: n.members as number, payments: n.payments as number, files: n.files as number, invoices: [...invoices], deleted: false, accounts: 0 };
      if (!confirm) return out;
      if (confirm !== slug) throw new Error("The name after --confirm doesn't match. Nothing was deleted.");
      // People who only ever worked here lose their account too; anyone in another gym, and our own admins, keep theirs.
      const people = await tx`select u.id from users u where not u.is_platform_admin and exists (select 1 from staff s where s.user_id = u.id and s.gym_id = ${g.id}) and not exists (select 1 from staff s where s.user_id = u.id and s.gym_id <> ${g.id})`;
      const ids = people.map((p) => p.id as string);
      // The rule that payments can't be deleted protects gyms from their staff. It is lifted only inside this transaction.
      await tx`alter table payments disable trigger payments_guard`;
      await tx`delete from gyms where id = ${g.id}`;
      await tx`alter table payments enable trigger payments_guard`;
      if (ids.length) {
        await tx`delete from auth_tokens where created_by in ${tx(ids)}`;
        await tx`delete from users where id in ${tx(ids)}`;
      }
      await tx`insert into admin_log (admin_name, action, detail) values ('delete-gym script', 'Deleted a gym', ${`At the owner's request · ${n.members} members, ${n.payments} payments`})`;
      return { ...out, deleted: true, accounts: ids.length };
    });
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("delete-gym.ts")) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--confirm");
  const confirm = at >= 0 ? args.splice(at, 2)[1] ?? "" : undefined;
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!args[0] || !url) { console.error("Usage: DATABASE_URL=... npm run delete-gym -- <slug> [--confirm <slug>]"); process.exit(1); }
  deleteGym(url, args[0], confirm).then((r) => {
    console.log("GymDost's invoices for this gym. Keep these for the accounts:\n" + JSON.stringify(r.invoices, null, 2));
    console.log(r.deleted
      ? `Deleted ${r.name}: ${r.members} members, ${r.payments} payments, ${r.accounts} accounts.${r.files ? ` Now delete the folder "${r.id}/" (${r.files} pictures) from file storage.` : ""}`
      : `${r.name} has ${r.members} members, ${r.payments} payments and ${r.files} pictures. Nothing was deleted. To delete it, add: --confirm ${args[0]}`);
  }, (e) => { console.error(e.message); process.exit(1); });
}
