import "server-only";
import { addDays, isIsoDate, zonedInstant } from "@/lib/dates";
import type { AttendanceDay, EntranceResult } from "@/lib/door";
import { normalisePhone } from "@/lib/format";
import { audit } from "../audit";
import { rateLimit } from "../auth";
import { now } from "../clock";
import { randomToken, readToken, safeEqual, signToken } from "../crypto";
import { withSystem, type Tx } from "../db";
import { env } from "../env";
import { AppError, notFound } from "../errors";
import type { GymCtx } from "../http";

const PAGE = 100;
/** Scanning or checking in again within this time is the same visit. */
export const SAME_VISIT_MINUTES = 10;

/** One day at the door, newest first. Trainers get their own clients only (row-level security). */
export async function attendanceDay(c: GymCtx, o: { date?: string; show: "all" | "blocked"; limit: number }): Promise<AttendanceDay> {
  const date = o.date && isIsoDate(o.date) ? o.date : c.today;
  const from = zonedInstant(date, "00:00", c.timezone).toISOString(), to = zonedInstant(addDays(date, 1), "00:00", c.timezone).toISOString();
  const limit = Math.min(1000, Math.max(1, o.limit || PAGE));
  const items = await c.tx`
    select k.id, k.at, k.method, k.result, k.reason, k.let_in, k.code, k.member_id, m.name as member_name, m.code as member_code, d.name as device_name
    from checkins k left join members m on m.id = k.member_id left join devices d on d.id = k.device_id
    where k.at >= ${from} and k.at < ${to} ${o.show === "blocked" ? c.tx`and k.result <> 'allowed'` : c.tx``}
    order by k.at desc, k.id limit ${limit + 1}`;
  const [n] = await c.tx`
    select count(distinct member_id) filter (where result = 'allowed')::int as people, count(*) filter (where result = 'allowed')::int as allowed,
      count(*) filter (where result = 'blocked')::int as blocked, count(*) filter (where result = 'unknown')::int as unknown
    from checkins where at >= ${from} and at < ${to}`;
  const hourly = await c.tx`select extract(hour from at at time zone ${c.timezone})::int as h, count(distinct member_id)::int as n from checkins
    where at >= ${from} and at < ${to} and result = 'allowed' group by 1`;
  const hours = Array<number>(24).fill(0);
  for (const r of hourly) hours[r.h] = r.n;
  // Trainers don't see money matters anywhere, so not the reason somebody was turned away either (see forTrainer).
  const shown = items.slice(0, limit).map((i) => (c.role === "trainer" ? { ...i, reason: null } : i));
  return { date, items: shown as unknown as AttendanceDay["items"], more: items.length > limit, counts: { ...n, hours } as AttendanceDay["counts"] };
}

/**
 * Judges and stores one check-in made here (desk or QR). The same visit isn't stored twice. The minute ahead is for presses at
 * the same moment: one that began first may get its turn last, and then the stored visit is a little later than its own clock.
 */
async function checkIn(tx: Tx, gymId: string, memberId: string, method: "desk" | "qr") {
  await tx`select pg_advisory_xact_lock(hashtext(${"checkin:" + memberId}))`;
  const [s] = await tx`select s.access, s.access_reason, m.name, app_now() as at from member_state s join members m on m.id = s.member_id where s.member_id = ${memberId} and s.gym_id = ${gymId}`;
  if (!s) throw notFound("Member");
  const result = s.access ? "allowed" : "blocked";
  const [same] = await tx`select at, reason from checkins where gym_id = ${gymId} and member_id = ${memberId} and result = ${result}
    and at > app_now() - make_interval(mins => ${SAME_VISIT_MINUTES}) and at <= app_now() + interval '1 minute' and not exists (
      select 1 from checkins l where l.member_id = ${memberId} and l.at > checkins.at and l.at <= app_now() + interval '1 minute' and l.result <> ${result})
    order by at desc limit 1`;
  if (!same) await tx`insert into checkins (gym_id, member_id, at, method, result, reason, created_at) values (${gymId}, ${memberId}, app_now(), ${method}, ${result}, ${s.accessReason}, app_now())`;
  return { ok: s.access as boolean, name: s.name as string, reason: s.accessReason as string | null, at: (same?.at ?? s.at) as string, repeat: !!same };
}
export const deskCheckIn = (c: GymCtx, memberId: string) => checkIn(c.tx, c.gymId, memberId, "desk");

/* ---------- the code at the entrance ---------- */
export const entranceUrl = (slug: string, token: string) => `${env.appUrl}/c/${slug}?k=${token}`;
export async function entranceCode(c: GymCtx) {
  const [g] = await c.tx`select slug, name, qr_token from gyms where id = ${c.gymId}`;
  return { url: entranceUrl(g.slug, g.qrToken), gym: g.name as string };
}
export async function newEntranceCode(c: GymCtx) {
  const [g] = await c.tx`update gyms set qr_token = ${randomToken(18)} where id = ${c.gymId} returning id`;
  if (!g) throw new AppError("forbidden", "Only the owner can make a new code.", 403);
  await audit(c, "Made a new entrance QR code", "The old printed code stopped working", "gym", c.gymId);
  return entranceCode(c);
}
/** The gym a printed code belongs to, or null when the code is wrong or was replaced. */
export async function gymByEntranceCode(slug: string, token: string) {
  if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug) || token.length < 16 || token.length > 80) return null;
  const [g] = await withSystem((tx) => tx`select id, slug, name, timezone, qr_token from gyms where slug = ${slug}`);
  return g && safeEqual(g.qrToken, token) ? { id: g.id as string, slug: g.slug as string, name: g.name as string, timezone: g.timezone as string } : null;
}

const REMEMBER_DAYS = 180;
export const entranceCookie = { days: REMEMBER_DAYS, name: (gymId: string) => `gd_visit_${gymId.slice(0, 8)}` };
export const readVisitor = (cookie: string | undefined, gymId: string) => {
  try {
    const p = cookie ? readToken<{ m: string; g: string }>(cookie, "entrance") : null;
    return p?.g === gymId ? p.m : null;
  } catch { return null; }
};
/** Checks a member in from their own phone. `who` is only needed the first time; after that the signed cookie knows. */
export async function entranceCheckIn(o: { slug: string; token: string; ip: string; remembered: (gymId: string) => string | null; who?: { phone: string; code: string } }): Promise<{ result: EntranceResult; cookie?: { name: string; value: string } }> {
  await rateLimit(`entrance-ip:${o.ip}`, 600, 3600); // a whole gym shares one Wi-Fi address
  const gym = await gymByEntranceCode(o.slug, o.token);
  if (!gym) throw new AppError("old_code", "This code no longer works. Scan the one at the entrance again, or ask at the desk.", 410);
  let memberId = o.who ? null : o.remembered(gym.id);
  if (o.who) {
    const phone = normalisePhone(o.who.phone);
    const code = /^\d{1,9}$/.test(o.who.code.trim()) ? Number(o.who.code) : null;
    await rateLimit(`entrance-try:${gym.id}:${phone ?? o.who.phone.slice(0, 40)}`, 8, 900);
    await rateLimit(`entrance-new:${gym.id}:${o.ip}`, 60, 900);
    if (phone && code) {
      const [m] = await withSystem((tx) => tx`select id from members where gym_id = ${gym.id} and phone = ${phone} and code = ${code}`);
      memberId = m?.id ?? null;
    }
    // One answer for every wrong combination, so nobody can find out who trains here.
    if (!memberId) throw new AppError("no_match", "That phone and member number don't match. The desk can tell you your number.", 404);
  }
  if (!memberId) throw new AppError("who", "Enter your phone and member number.", 401);
  await rateLimit(`entrance-member:${memberId}`, 30, 3600);
  const id = memberId;
  const r = await withSystem((tx) => checkIn(tx, gym.id, id, "qr"));
  return {
    result: { ok: r.ok, name: r.name.split(/\s+/)[0], gym: gym.name, reason: r.reason, at: r.at, now: now().toISOString(), repeat: r.repeat, timezone: gym.timezone },
    cookie: { name: entranceCookie.name(gym.id), value: signToken({ m: id, g: gym.id }, "entrance", REMEMBER_DAYS * 86400) },
  };
}
