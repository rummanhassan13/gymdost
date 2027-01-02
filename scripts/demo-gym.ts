/**
 * Makes a made-up gym, "Iron Republic Fitness", with 75 days of history, to show Nafaro to gym owners.
 * It goes through the same rules as the real app, day by day, so every figure adds up.
 *
 *   DATABASE_URL=... APP_SECRET=... APP_URL=... npm run demo-gym -- --email demo@example.com
 *   ... npm run demo-gym -- --email demo@example.com --fresh      deletes the old demo gym first
 *
 * It prints the password once. The gym's phone numbers start with 0390, which no Pakistani network uses,
 * so a reminder sent by mistake reaches nobody. Dates end today; run it again with --fresh before a sales visit.
 */
import { randomBytes } from "node:crypto";

const DAYS = 75;
const SLUG = "iron-republic-demo";
const MALE = ["Ali", "Bilal", "Hamza", "Usman", "Hassan", "Ahmed", "Zain", "Faisal", "Saad", "Omer", "Fahad", "Talha", "Haris", "Danish", "Waleed", "Arslan", "Kamran", "Junaid", "Adeel", "Asad", "Rehan", "Shoaib", "Noman", "Waqas", "Yasir"];
const FEMALE = ["Ayesha", "Fatima", "Sana", "Hira", "Mahnoor", "Zara", "Amna", "Iqra", "Maryam", "Rabia", "Sidra", "Komal", "Laiba", "Hafsa"];
const LAST = ["Raza", "Khan", "Malik", "Butt", "Chaudhry", "Qureshi", "Sheikh", "Javed", "Iqbal", "Riaz", "Mirza", "Shah", "Siddiqui", "Rana", "Anwar", "Haider", "Tariq", "Mehmood", "Aslam", "Farooq"];

/** Random, but the same on the same day. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export async function makeDemoGym(o: { email: string; deskEmail?: string; password?: string; fresh?: boolean }) {
  process.env.ALLOW_TEST_CLOCK = "1"; // moves the clock inside this script only, never in the app
  const { addDays, todayIn, zonedInstant } = await import("../src/lib/dates");
  const { setTestNow } = await import("../src/server/clock");
  const { hashPassword } = await import("../src/server/crypto");
  const { withSystem } = await import("../src/server/db");
  const { createGym, openGym } = await import("../src/server/services/gyms");
  const { createMember, extend, freeze } = await import("../src/server/services/members");
  const { putReminders } = await import("../src/server/services/messages");
  const { recordPayment, reversePayment } = await import("../src/server/services/payments");
  const { addInboxItem } = await import("../src/server/services/inbox");
  const { deleteGym } = await import("./delete-gym");
  const sharp = (await import("sharp")).default;
  type Tx = Parameters<Parameters<typeof withSystem>[0]>[0];

  const [old] = await withSystem((tx) => tx`select id from gyms where slug = ${SLUG}`);
  if (old && !o.fresh) throw new Error("The demo gym is already there. Add --fresh to replace it.");
  if (old) await deleteGym(process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL!, SLUG, SLUG);

  const zone = "Asia/Karachi", real = new Date(), today = todayIn(zone, real), start = addDays(today, -DAYS);
  const r = random(Number(today.replace(/-/g, "")));
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const phone = () => `+92390${String(int(1_000_000, 9_999_999))}`;
  const at = (day: string, h: number, m = int(0, 59)) => zonedInstant(day, `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, zone);
  const password = o.password ?? `demo-${randomBytes(6).toString("base64url")}`;
  const hash = await hashPassword(password);

  const gym = await withSystem(async (tx) => {
    const [taken] = await tx`select 1 from users where email = ${o.email.toLowerCase()}`;
    if (taken) throw new Error("That email already has a Nafaro account. Use another one for the demo.");
    const [u] = await tx`insert into users (name, email, password_hash, terms_accepted_at) values ('Kashif Demo', ${o.email.toLowerCase()}, ${hash}, now()) returning id`;
    const g = await createGym(tx, { userId: u.id, ownerName: "Kashif Demo", ownerPhone: null, ownerEmail: o.email.toLowerCase(), gymName: "Iron Republic Fitness (demo)", area: "Johar Town", city: "Lahore" });
    await tx`update gyms set slug = ${SLUG}, owner_phone = ${phone()}, raast_id = '0390-1234567', account_title = 'Iron Republic Demo', created_at = ${at(start, 9)} where id = ${g.id}`;
    await openGym(tx, g.id);
    // Kept open, so the demo never sends anyone to Billing
    await tx`update subscriptions set trial_ends_at = now() + interval '365 days' where gym_id = ${g.id}`;
    const staff: Record<string, { userId: string; name: string }> = { owner: { userId: u.id, name: "Kashif Demo" } };
    for (const [role, name] of [["manager", "Nadia Demo"], ["receptionist", "Usman Demo"], ["trainer", "Faisal Demo"]] as const) {
      const [s] = await tx`insert into users (name, email, password_hash) values (${name}, ${(role === "receptionist" && o.deskEmail) || `${role}.${randomBytes(4).toString("hex")}@example.com`}, null) returning id`;
      const [p] = await tx`insert into staff (gym_id, user_id, role, name, joined_at) values (${g.id}, ${s.id}, ${role}, ${name}, now()) returning id`;
      staff[role] = { userId: s.id, name }; if (role === "trainer") staff.trainerId = { userId: p.id, name };
    }
    await tx`update plans set name = 'Monthly gym', price = 5000 where gym_id = ${g.id}`;
    await tx`insert into plans (gym_id, name, price, months, sort) values (${g.id}, 'Gym + cardio', 6500, 1, 1), (${g.id}, 'Student', 3500, 1, 2), (${g.id}, 'Ladies timing', 4500, 1, 3), (${g.id}, 'Quarterly', 13500, 3, 4)`;
    return { id: g.id, staff, plans: Object.fromEntries((await tx`select name, id from plans where gym_id = ${g.id}`).map((p) => [p.name, p.id as string])) };
  });
  const as = (tx: Tx, who: "owner" | "manager" | "receptionist", day: string) => ({ tx, gymId: gym.id, userId: gym.staff[who].userId, actor: gym.staff[who].name, role: who, today: day });

  interface P { id: string; name: string; hour: number; often: number; pays: number; cash: boolean; stopsAfter: string | null; lateBy: number }
  const people: P[] = [], used = new Set<string>();
  const add = async (tx: Tx, day: string, due: string) => {
    const woman = r() < 0.27;
    let name = ""; do name = `${pick(woman ? FEMALE : MALE)} ${pick(LAST)}`; while (used.has(name)); used.add(name);
    const plan = woman ? pick(["Ladies timing", "Ladies timing", "Gym + cardio"]) : pick(["Monthly gym", "Monthly gym", "Monthly gym", "Gym + cardio", "Student", "Quarterly"]);
    const id = await createMember(as(tx, "owner", day), { name, phone: phone(), gender: woman ? "F" : "M", planId: gym.plans[plan], trainerId: r() < 0.15 ? gym.staff.trainerId.userId : null, joinDate: day === start ? addDays(due, -30 * int(1, 14)) : day, dueDate: due, optIn: r() > 0.06, lang: pick(["roman", "roman", "roman", "ur", "en"]) });
    const w = r();
    people.push({ id, name, hour: pick([6, 7, 7, 8, 9, 17, 18, 18, 19, 19, 20, 20, 21]), often: w > 0.75 ? 0.75 : w > 0.35 ? 0.5 : 0.2, pays: 0.96, cash: r() < 0.5, lateBy: r() < 0.6 ? 0 : int(1, 3), stopsAfter: r() < 0.16 ? addDays(today, -int(4, 60)) : null });
  };

  for (let d = 0; d <= DAYS; d++) {
    const day = addDays(start, d), cap = d === DAYS ? real : null;
    const move = (h: number, m?: number) => { const t = at(day, h, m); if (cap && t > cap) return false; setTestNow(t); return true; };
    if (!move(6)) break;
    await withSystem(async (tx) => {
      if (d === 0) for (let i = 0; i < 105; i++) await add(tx, day, addDays(day, int(0, 29)));
      else if (r() < 0.45) await add(tx, day, day);
      if (move(10, 0)) {
        const rows = await tx`select m.id, (m.due_date - ${day}::date)::int as n from members m join member_state s on s.member_id = m.id where m.gym_id = ${gym.id} and s.status in ('active','due_soon','due_today','overdue') and m.opt_in and (m.due_date - ${day}::date)::int in (3, 0, -2)`;
        await putReminders({ ...as(tx, "manager", day), role: "system", actor: "Nafaro" }, rows.map((x) => ({ memberId: x.id as string, key: x.n === 3 ? "before" as const : x.n === 0 ? "today" as const : "overdue" as const })), true);
        // Staff sent them, except today's
        if (d < DAYS) await tx`update messages set status = 'opened', sent_at = app_now() + interval '20 minutes', acted_at = app_now() + interval '20 minutes', acted_name = ${gym.staff[d % 3 ? "receptionist" : "manager"].name} where gym_id = ${gym.id} and status = 'todo'`;
      }
    });
    await withSystem(async (tx) => {
      const state = new Map((await tx`select s.member_id, s.access, s.access_reason, s.status, m.due_date, s.price from member_state s join members m on m.id = s.member_id where s.gym_id = ${gym.id}`).map((x) => [x.memberId as string, x]));
      const visits: Record<string, unknown>[] = [];
      for (const p of people) {
        const s = state.get(p.id)!;
        const gone = !!p.stopsAfter && day > p.stopsAfter;
        if (!gone && s.status !== "frozen" && s.dueDate <= addDays(day, -p.lateBy) && r() < p.pays && move(Math.min(22, p.hour))) {
          await recordPayment(as(tx, r() < 0.8 ? "receptionist" : "manager", day), { memberId: p.id, amount: s.price, method: p.cash ? "cash" : pick(["raast", "raast", "wallet", "bank"] as const), ref: `TRX${int(10_000_000, 99_999_999)}`, source: p.cash ? "desk" : "inbox" });
          s.access = true; s.accessReason = null;
        }
        if ((!gone || r() < 0.03) && s.status !== "frozen" && r() < p.often) {
          const t = at(day, p.hour);
          if (!cap || t <= cap) visits.push({ gymId: gym.id, memberId: p.id, at: t.toISOString(), createdAt: t.toISOString(), method: r() < 0.9 ? "fingerprint" : "qr", result: s.access ? "allowed" : "blocked", reason: s.accessReason });
        }
      }
      if (visits.length) await tx`insert into checkins ${tx(visits as any)}`;
      if (d < DAYS) await tx`update messages set status = 'opened', sent_at = app_now(), acted_at = app_now(), acted_name = ${gym.staff[d % 3 ? "receptionist" : "manager"].name} where gym_id = ${gym.id} and status = 'todo'`;
    });
    if (d === DAYS - 9 && move(18)) await withSystem(async (tx) => {
      const c = as(tx, "owner", day), ok = people.filter((p) => !p.stopsAfter);
      await freeze(c, ok[3].id, 21, "Travelling to Karachi"); await freeze(c, ok[8].id, 14, "Exams");
      await extend(c, ok[12].id, 3, "Gym closed for repairs");
      const [p] = await tx`select id from payments where gym_id = ${gym.id} and method = 'cash' and status = 'confirmed' order by recorded_at desc limit 1`;
      await reversePayment(c, p.id, "Entered twice by mistake");
    });
  }

  // Three receipts waiting: one clean, one short, one that was used before
  setTestNow(null);
  await withSystem(async (tx) => {
    const due = await tx`select m.id, m.name, s.price from members m join member_state s on s.member_id = m.id where m.gym_id = ${gym.id} and s.status in ('overdue','due_today','due_soon') order by m.due_date desc limit 3`;
    const [before] = await tx`select ref from payments where gym_id = ${gym.id} and ref is not null and status = 'confirmed' order by paid_at desc limit 1`;
    for (const [i, m] of due.entries()) {
      const amount = i === 1 ? Math.round(m.price * 0.6) : m.price, ref = i === 2 ? before.ref : `TRX${int(10_000_000, 99_999_999)}`;
      const lines = [["Rs. " + amount.toLocaleString("en-PK"), 54, 700], ["Transfer successful", 26, 400], ["From: " + m.name, 28, 400], ["To: Iron Republic Demo  0390-1234567", 28, 400], [new Date(real.getTime() - 3_600_000 * (i + 1)).toLocaleString("en-GB", { timeZone: zone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", ""), 28, 400], ["Transaction ID: " + ref, 28, 400]] as const;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="720"><rect width="760" height="720" fill="#fff"/><text x="60" y="80" font-family="sans-serif" font-size="22" fill="#888">MADE-UP SAMPLE RECEIPT</text>${lines.map(([t, size, w], n) => `<text x="60" y="${180 + n * 80}" font-family="sans-serif" font-size="${size}" font-weight="${w}" fill="#18252b">${t}</text>`).join("")}</svg>`;
      await addInboxItem(tx, { gymId: gym.id, via: "link", memberId: m.id, bytes: await sharp(Buffer.from(svg)).png().toBuffer(), mime: "image/png", fromName: m.name } as any);
    }
  });
  const [n] = await withSystem((tx) => tx`select (select count(*)::int from members where gym_id = ${gym.id}) as members, (select count(*)::int from payments where gym_id = ${gym.id}) as payments, (select count(*)::int from checkins where gym_id = ${gym.id}) as checkins`);
  return { ...n, email: o.email, password } as { members: number; payments: number; checkins: number; email: string; password: string };
}

if (process.argv[1]?.endsWith("demo-gym.ts")) {
  const i = process.argv.indexOf("--email");
  if (i < 0 || !process.argv[i + 1]) { console.error("Add --email and an address to sign in with."); process.exit(1); }
  makeDemoGym({ email: process.argv[i + 1], fresh: process.argv.includes("--fresh") }).then((r) => {
    console.log(`Ready: ${r.members} members, ${r.payments} payments, ${r.checkins} check-ins.\nSign in at ${process.env.APP_URL}/login\n  ${r.email}\n  ${r.password}\nThe three receipts are read when the clock next runs.`);
    process.exit(0);
  }, (e) => { console.error(e.message); process.exit(1); });
}
