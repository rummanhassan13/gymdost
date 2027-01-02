import "server-only";
import { normalisePhone } from "@/lib/format";
import type { Role } from "@/lib/types";
import { audit } from "../audit";
import { checkPasswordRules, findUser, parseIdentifier, rateLimit, startSession } from "../auth";
import { checkPassword, hashPassword, randomToken, sha256 } from "../crypto";
import { withSystem, type Tx } from "../db";
import { env } from "../env";
import { AppError, forbidden, notFound } from "../errors";
import { createGym } from "./gyms";
import { sendEmail } from "./email";

const link = (token: string) => `${env.appUrl}/link/${token}`;

export async function issueLink(tx: Tx, o: { userId: string; kind: "reset" | "invite"; hours: number; staffId?: string; by?: string }) {
  const token = randomToken(24);
  await tx`update auth_tokens set used_at = now() where user_id = ${o.userId} and kind = ${o.kind} and used_at is null and staff_id is not distinct from ${o.staffId ?? null}`;
  await tx`insert into auth_tokens (user_id, kind, token_hash, staff_id, created_by, expires_at)
    values (${o.userId}, ${o.kind}, ${sha256(token)}, ${o.staffId ?? null}, ${o.by ?? null}, now() + make_interval(hours => ${o.hours}))`;
  return link(token);
}

/** A link to set a new password must not outlive a change in who may open the account. */
export const cancelResetLinks = (tx: Tx, userId: string) => tx`update auth_tokens set used_at = now() where user_id = ${userId} and kind = 'reset' and used_at is null`;

/**
 * A number a gym typed into an invitation has an account row, but nobody has ever opened it. Its real owner may still sign
 * up with it, once that invitation is over. Never an admin who hasn't opened their link yet.
 */
async function unopened(tx: Tx, users: Record<string, any>[]) {
  const [u] = users;
  if (users.length !== 1 || u.passwordHash || u.isPlatformAdmin || u.disabled) return null;
  const [open] = await tx`select 1 from auth_tokens where user_id = ${u.id} and kind = 'invite' and used_at is null and expires_at > now() limit 1`;
  if (open) throw new AppError("invited", "A gym has invited you with this phone or email. Open the link they sent you, or try again in 3 days.", 409);
  return u.id as string;
}

/** A new account and its gym. They are signed in, but the gym stays shut until Nafaro's team activates it (services/admin.ts). */
export async function signUp(i: { name: string; gymName: string; area: string; city: string; phone: string; email: string | null; password: string; source: string }) {
  const phone = normalisePhone(i.phone);
  if (!phone) throw new AppError("bad_phone", "Enter a Pakistani mobile number, like 0300 1234567.");
  checkPasswordRules(i.password);
  const hash = await hashPassword(i.password);
  return withSystem(async (tx) => {
    const email = i.email?.toLowerCase() || null;
    const there = await tx`select * from users where phone = ${phone} or (email is not null and email = ${email}) for update`;
    const mine = there.length ? await unopened(tx, there) : null;
    if (there.length && !mine) throw new AppError("taken", "There's already an account with this phone or email. Sign in instead.", 409);
    if (mine) await cancelResetLinks(tx, mine);
    const [u] = mine
      ? await tx`update users set name = ${i.name}, email = ${email}, phone = ${phone}, password_hash = ${hash}, terms_accepted_at = now() where id = ${mine} returning id`
      : await tx`insert into users (name, email, phone, password_hash, terms_accepted_at) values (${i.name}, ${email}, ${phone}, ${hash}, now()) returning id`;
    const gym = await createGym(tx, { userId: u.id, ownerName: i.name, ownerPhone: phone, ownerEmail: email, gymName: i.gymName, area: i.area, city: i.city, source: i.source });
    await startSession(tx, u.id, { gymId: gym.id });
    return gym;
  });
}

/** Always answers the same way, so it can't be used to find out who has an account. */
export async function requestReset(identifier: string) {
  const id = parseIdentifier(identifier);
  if (!id) return;
  const mail = await withSystem(async (tx) => {
    const u = await findUser(tx, id);
    if (!u?.email || u.disabled) return null;
    return { to: u.email as string, name: u.name as string, url: await issueLink(tx, { userId: u.id, kind: "reset", hours: 1 }) };
  });
  if (mail) await sendEmail({ to: mail.to, subject: "Set a new Nafaro password", text: `Hi ${mail.name},\n\nOpen this link within an hour to set a new password:\n${mail.url}\n\nIf you didn't ask for this, ignore this email.` });
}

/** What a reset or invitation link is for. An invitation shows the name the gym typed, not the one on the account, and never sets an admin's first password. */
export async function readLink(token: string) {
  return withSystem(async (tx) => {
    const [t] = await tx`
      select t.id, t.kind, t.user_id, t.staff_id, coalesce(s.name, u.name) as name, u.password_hash is not null or (u.is_platform_admin and t.kind = 'invite') as has_password, g.name as gym, s.role
      from auth_tokens t join users u on u.id = t.user_id left join staff s on s.id = t.staff_id left join gyms g on g.id = s.gym_id
      where t.token_hash = ${sha256(token)} and t.used_at is null and t.expires_at > now() and not u.disabled`;
    if (!t) throw new AppError("link_expired", "This link has expired or was already used. Ask for a new one.", 410);
    return t as unknown as { id: string; kind: "reset" | "invite"; userId: string; staffId: string | null; name: string; hasPassword: boolean; gym: string | null; role: Role | null };
  });
}

/** Sets a password from a link. Someone who already has an account proves it with their current password to join a gym. */
export async function useLink(token: string, password: string) {
  const t = await readLink(token);
  const joining = t.kind === "invite" && t.hasPassword;
  if (joining) await rateLimit(`link-password:${t.userId}`, 8, 900); // per person, or a new link would allow more guesses
  else checkPasswordRules(password);
  const hash = joining ? null : await hashPassword(password);
  return withSystem(async (tx) => {
    const used = await tx`update auth_tokens set used_at = now() where id = ${t.id} and used_at is null returning id`;
    if (!used.length) throw new AppError("link_expired", "This link was already used.", 410);
    const [u] = await tx`select * from users where id = ${t.userId} for update`;
    if (joining) {
      if (!(await checkPassword(password, u.passwordHash))) throw new AppError("bad_login", "That isn't the password of your existing Nafaro account.", 401);
    } else {
      await tx`update users set password_hash = ${hash} where id = ${u.id}`;
      await tx`delete from sessions where user_id = ${u.id}`; // sign out everywhere
      // First time in. Another gym may have typed this number together with an email of its own, which could then reset the
      // password. Only what the gym that sent this link typed stays on the account.
      if (t.kind === "invite") await tx`update users u set phone = case when u.phone = s.phone then u.phone end, email = case when u.email = s.email then u.email end from staff s where s.id = ${t.staffId} and u.id = ${u.id}`;
    }
    await cancelResetLinks(tx, u.id);
    let gymId: string | null = null;
    if (t.staffId) {
      const [s] = await tx`update staff set active = true, joined_at = coalesce(joined_at, now()) where id = ${t.staffId} returning gym_id, name, role`;
      gymId = s.gymId;
      await audit({ tx, gymId: s.gymId, userId: u.id, actor: s.name }, "Joined the team", s.role);
    }
    await startSession(tx, u.id, { gymId, mfaPending: u.totpEnabled });
    return { mfa: u.totpEnabled as boolean };
  });
}

/* ---------- staff: called after the owner check, and re-checked here ---------- */
interface Owner { userId: string; gymId: string; actor: string }

export async function inviteStaff(o: Owner, i: { name: string; phone: string | null; email: string | null; role: Role }) {
  const phone = i.phone ? normalisePhone(i.phone) : null;
  if (i.phone && !phone) throw new AppError("bad_phone", "Enter a Pakistani mobile number, like 0300 1234567.");
  const email = i.email?.toLowerCase() || null;
  if (!phone && !email) throw new AppError("contact", "Add a phone number or email. They sign in with it.");
  return withSystem(async (tx) => {
    const found = await tx`select id from users where (phone is not null and phone = ${phone}) or (email is not null and email = ${email})`;
    if (found.length > 1) throw new AppError("two_people", "This phone number and this email belong to two different accounts. Enter only the one this person signs in with.", 409);
    let [u] = found;
    if (!u) [u] = await tx`insert into users (name, phone, email) values (${i.name}, ${phone}, ${email}) returning id`;
    const [old] = await tx`select id, active, joined_at from staff where gym_id = ${o.gymId} and user_id = ${u.id}`;
    if (old?.active) throw new AppError("already_staff", "This person is already on your team.", 409);
    // Not active until they open the link themselves, so typing a stranger's number gives nobody access.
    const [s] = old
      ? await tx`update staff set role = ${i.role}, name = ${i.name}, phone = ${phone}, email = ${email}, joined_at = null where id = ${old.id} returning id`
      : await tx`insert into staff (gym_id, user_id, role, name, phone, email, active) values (${o.gymId}, ${u.id}, ${i.role}, ${i.name}, ${phone}, ${email}, false) returning id`;
    await audit({ tx, ...o }, "Invited staff", `${i.name} · ${i.role}`, "staff", s.id);
    return { staffId: s.id as string, url: await issueLink(tx, { userId: u.id, kind: "invite", hours: 72, staffId: s.id, by: o.userId }) };
  });
}

/**
 * A new link for someone on the team: an invitation if they never joined, otherwise a new password.
 * An owner can only reset people whose account belongs to this gym alone; others reset it themselves by email.
 */
export async function staffLink(o: Owner, staffId: string, alsoTwoStep = false) {
  return withSystem(async (tx) => {
    const [s] = await tx`select s.*, u.is_platform_admin from staff s join users u on u.id = s.user_id where s.id = ${staffId} and s.gym_id = ${o.gymId}`;
    if (!s) throw notFound("Staff member");
    if (!s.joinedAt) return { url: await issueLink(tx, { userId: s.userId, kind: "invite", hours: 72, staffId, by: o.userId }) };
    if (!s.active) throw new AppError("inactive", "Turn this person's access back on first.");
    if (s.userId === o.userId) throw new AppError("self", "Change your own password under My account.");
    const [elsewhere] = await tx`select 1 from staff where user_id = ${s.userId} and gym_id <> ${o.gymId}`;
    if (elsewhere || s.isPlatformAdmin || s.role === "owner") throw forbidden("This person uses the same account elsewhere, so they need to reset the password themselves from the sign-in page.");
    if (alsoTwoStep) await tx`update users set totp_enabled = false, totp_secret = null, recovery_codes = '{}' where id = ${s.userId}`;
    await audit({ tx, ...o }, alsoTwoStep ? "Reset password and 2-step login" : "Made a new password link", s.name, "staff", staffId);
    return { url: await issueLink(tx, { userId: s.userId, kind: "reset", hours: 24, by: o.userId }) };
  });
}
