import "server-only";
import { PRICING } from "@/lib/pricing";
import type { Tx } from "../db";
import { audit } from "../audit";

export const TRIAL_DAYS = PRICING.trialDays;

/** Creates a gym with its owner. It stays shut until `openGym`. Used by sign-up, the demo gym and tests. */
export async function createGym(tx: Tx, o: { userId: string; ownerName: string; ownerPhone: string | null; ownerEmail: string | null; gymName: string; area?: string; city?: string; source?: string }) {
  const base = o.gymName.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "gym";
  let slug = base.length < 2 ? `${base}-gym` : base;
  for (let i = 0; (await tx`select 1 from gyms where slug = ${slug}`).length; i++) slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  const [g] = await tx`insert into gyms (slug, name, area, city, owner_phone, signup_source, created_at) values (${slug}, ${o.gymName}, ${o.area ?? ""}, ${o.city ?? ""}, ${o.ownerPhone}, ${o.source ?? ""}, app_now()) returning id`;
  await tx`insert into staff (gym_id, user_id, role, name, phone, email, joined_at) values (${g.id}, ${o.userId}, 'owner', ${o.ownerName}, ${o.ownerPhone}, ${o.ownerEmail}, now())`;
  await tx`insert into plans (gym_id, name, price, months, sort) values (${g.id}, 'Monthly', 5000, 1, 0)`;
  await audit({ tx, gymId: g.id, userId: o.userId, actor: o.ownerName }, "Created the gym", o.gymName);
  return { id: g.id as string, slug };
}

/** Opens a new gym's dashboard. The free days count from now, however long it waited. */
export async function openGym(tx: Tx, gymId: string): Promise<{ trialEndsAt: string }> {
  await tx`update gyms set approval = 'open', approved_at = app_now(), declined_reason = '' where id = ${gymId}`;
  const [s] = await tx`insert into subscriptions (gym_id, trial_ends_at) values (${gymId}, app_now() + make_interval(days => ${TRIAL_DAYS}))
    on conflict (gym_id) do update set trial_ends_at = excluded.trial_ends_at returning trial_ends_at`;
  return { trialEndsAt: s.trialEndsAt };
}
