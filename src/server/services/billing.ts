import "server-only";
import { addDays, addMonths, dayOf, diffDays, todayIn } from "@/lib/dates";
import { fmtLongDate, pkr } from "@/lib/format";
import { DOOR_PLANS, monthlyBill, PLAN_LABEL, PRICING, type BillingPlan } from "@/lib/pricing";
import { normaliseRef } from "@/lib/renewal";
import type { BillingView, Invoice, SubscriptionStatus } from "@/lib/billing-types";
import { audit } from "../audit";
import { onlineProvider, payTo, type BillingEvent } from "../billing/provider";
import { now } from "../clock";
import { withSystem, type Tx } from "../db";
import { env } from "../env";
import { AppError, notFound } from "../errors";
import { sendEmail } from "./email";

/*
 * How GymDost bills the gyms. The rules are written out in docs/BILLING.md.
 * Everything here runs with full database access, so every query names the gym.
 * Order of locks: the subscription first, then its invoices.
 */
const SYSTEM = "GymDost";
type Who = { userId: string | null; actor: string };
type Mail = { to: string; subject: string; text: string };

interface Sub {
  gymId: string; gymName: string; timezone: string; paused: boolean; today: string;
  plan: BillingPlan; nextPlan: BillingPlan | null; status: SubscriptionStatus; trialEndsAt: string;
  currentPeriodStart: string | null; currentPeriodEnd: string | null; anchorDay: number | null; cancelAtPeriodEnd: boolean;
}

async function lockSub(tx: Tx, gymId: string): Promise<Sub> {
  const [s] = await tx`
    select b.*, g.name as gym_name, g.timezone, g.suspended as paused from subscriptions b join gyms g on g.id = b.gym_id where b.gym_id = ${gymId} for update of b`;
  if (!s) throw notFound("Gym");
  return { ...s, today: todayIn(s.timezone, now()) } as unknown as Sub;
}

/** Members a gym pays for: everyone who hasn't left, isn't frozen and isn't more than 30 days late. */
export async function countActive(tx: Tx, gymId: string): Promise<number> {
  const [r] = await tx`select count(*)::int as n from member_state where gym_id = ${gymId} and status in ('active','due_soon','due_today','overdue')`;
  return r.n;
}

/** The next bill. The door is on Standard only, so a gym with a machine switched on is billed on Standard, also when it chose Starter before it added the machine. */
async function nextBill(tx: Tx, gymId: string, wanted: BillingPlan, members: number) {
  const bill = monthlyBill(wanted, members);
  if (bill.plan !== "starter") return bill;
  const [door] = await tx`select 1 from devices where gym_id = ${gymId} and active limit 1`;
  return door ? { ...monthlyBill("standard", members), moved: true, door: true } : bill;
}

const trialRunning = (s: Pick<Sub, "currentPeriodEnd" | "trialEndsAt">) => !s.currentPeriodEnd && now() < new Date(s.trialEndsAt);

/** The status that follows from the dates and the invoices. Never stored anywhere else, so it can't drift. */
async function statusNow(tx: Tx, s: Sub): Promise<SubscriptionStatus> {
  if (s.status === "cancelled") return "cancelled";
  const rows = await tx`select status, due_date from invoices where gym_id = ${s.gymId} and status in ('open','submitted') order by due_date`;
  const late = (st: string) => Math.max(0, ...rows.filter((r) => r.status === st).map((r) => diffDays(s.today, r.dueDate)));
  if (late("open") > PRICING.suspendAfterDays) return "suspended";
  // A transfer waiting for our check never makes things worse, but only a confirmed one opens a stopped gym again.
  if (s.status === "suspended" && late("submitted") > PRICING.suspendAfterDays) return "suspended";
  if (late("open") > 0) return "past_due";
  return trialRunning(s) ? "trialing" : "active";
}

async function setStatus(tx: Tx, s: Sub, status: SubscriptionStatus) {
  if (status === s.status) return false;
  await tx`update subscriptions set status = ${status}, updated_at = app_now() where gym_id = ${s.gymId}`;
  s.status = status;
  return true;
}

async function ownerMail(tx: Tx, s: Sub, subject: string, text: string): Promise<Mail[]> {
  const rows = await tx`select u.email, u.name from staff f join users u on u.id = f.user_id where f.gym_id = ${s.gymId} and f.role = 'owner' and f.active and u.email is not null and not u.disabled`;
  return rows.map((u) => ({ to: u.email, subject, text: `Hi ${u.name},\n\n${text}\n\n${env.appUrl}/app/billing\n\nGymDost` }));
}

/** Makes the invoice for the month starting on `start` and moves the period on. */
async function issueInvoice(tx: Tx, s: Sub, start: string): Promise<Mail[]> {
  const anchor = s.anchorDay ?? dayOf(start);
  const end = addMonths(start, 1, anchor);
  const members = await countActive(tx, s.gymId);
  const wanted = s.nextPlan ?? s.plan;
  const bill = await nextBill(tx, s.gymId, wanted, members);
  const note = bill.door
    ? "A door machine is switched on, and the fingerprint door is part of Standard, so this month is on Standard."
    : bill.moved
    ? `You had ${members} active members on this day. Starter covers ${PRICING.starter.maxMembers}, so this month is on Standard.`
    : bill.plan !== s.plan ? `Plan changed from ${PLAN_LABEL[s.plan]} to ${PLAN_LABEL[bill.plan]}.` : "";
  const due = addDays(s.today, PRICING.payWithinDays);
  const [inv] = await tx`
    insert into invoices (gym_id, number, plan, period_start, period_end, active_members, amount, issued_at, due_date, note)
    values (${s.gymId}, 'GD-' || ${s.today.slice(0, 4)} || '-' || lpad(nextval('invoice_number')::text, 6, '0'), ${bill.plan}, ${start}, ${end}, ${members}, ${bill.amount}, app_now(), ${due}, ${note})
    returning number`;
  await tx`update subscriptions set plan = ${bill.plan}, next_plan = null, anchor_day = ${anchor}, current_period_start = ${start}, current_period_end = ${end}, updated_at = app_now() where gym_id = ${s.gymId}`;
  Object.assign(s, { plan: bill.plan, nextPlan: null, anchorDay: anchor, currentPeriodStart: start, currentPeriodEnd: end });
  await audit({ tx, gymId: s.gymId, actor: SYSTEM }, "GymDost invoice made", `${inv.number} · ${pkr(bill.amount)} for ${members} active members · due ${due}${bill.moved ? " · moved from Starter to Standard" : ""}`, "invoice", inv.number);
  return ownerMail(tx, s, `GymDost invoice ${inv.number}: ${pkr(bill.amount)}`, `Your GymDost invoice for ${fmtLongDate(start)} to ${fmtLongDate(addDays(end, -1))} is ready: ${pkr(bill.amount)} for ${members} active members.${note ? ` ${note}` : ""} Please pay by ${fmtLongDate(due)}.`);
}

/**
 * Brings one gym's billing up to today: invoices that are due, late payment, and a cancellation that has come round.
 * Running it again changes nothing. After missed runs it makes one invoice for each month that began since.
 */
export async function advance(tx: Tx, gymId: string): Promise<{ issued: number; status: SubscriptionStatus; mails: Mail[] }> {
  const s = await lockSub(tx, gymId);
  const mails: Mail[] = [];
  let issued = 0;
  if (s.status === "cancelled" || s.paused) return { issued, status: s.status, mails };

  const before = s.status;
  await setStatus(tx, s, await statusNow(tx, s));
  for (let i = 0; i < 36; i++) {
    const start = s.currentPeriodEnd ?? (trialRunning(s) ? null : todayIn(s.timezone, new Date(s.trialEndsAt)));
    if (!start || start > s.today) break;
    if (s.cancelAtPeriodEnd) {
      await setStatus(tx, s, "cancelled");
      await tx`update subscriptions set cancel_at_period_end = false where gym_id = ${gymId}`;
      await audit({ tx, gymId, actor: SYSTEM }, "GymDost plan ended", "Cancelled by the owner. The gym's records are kept.");
      break;
    }
    if (s.status === "suspended") break; // a stopped gym isn't charged for time it can't use
    mails.push(...(await issueInvoice(tx, s, start)));
    issued++;
    await setStatus(tx, s, await statusNow(tx, s));
  }
  if (s.status !== before && s.status === "past_due") mails.push(...(await ownerMail(tx, s, "Your GymDost invoice is overdue", `Please pay it within ${PRICING.suspendAfterDays} days to keep everything running.`)));
  if (s.status !== before && s.status === "suspended") {
    await audit({ tx, gymId, actor: SYSTEM }, "GymDost plan stopped", `An invoice is more than ${PRICING.suspendAfterDays} days late. Everything can still be read and exported, and the door keeps working.`);
    mails.push(...(await ownerMail(tx, s, "Your GymDost plan has stopped", "An invoice is unpaid, so your team can look at and export everything but not add to it. Your door keeps working for members who were paid up. Paying the invoice starts everything again.")));
  }
  return { issued, status: s.status, mails };
}

/** Emails go out after the change is saved. A failed email never undoes billing. */
export async function deliver(mails: Mail[]) {
  for (const m of mails) await sendEmail(m).catch((e) => console.error("[billing email]", e));
}

/* ---------- paying ---------- */
async function lockInvoice(tx: Tx, gymId: string, id: string) {
  const [i] = await tx`select * from invoices where id = ${id} and gym_id = ${gymId} for update`;
  if (!i) throw notFound("Invoice");
  return i;
}
const invoiceGym = async (tx: Tx, id: string) => {
  const [i] = await tx`select gym_id from invoices where id = ${id}`;
  if (!i) throw notFound("Invoice");
  return i.gymId as string;
};
const refUsed = (e: { code?: string; constraint_name?: string }) => {
  if (e.code === "23505" && String(e.constraint_name) === "invoices_ref") throw new AppError("duplicate_ref", "This transaction ID was already used for a GymDost invoice. Check the ID on your receipt.", 409);
  throw e;
};

/** The owner says they've sent a transfer. Nothing counts as paid until GymDost has seen the money. */
export async function submitTransfer(gymId: string, who: Who, invoiceId: string, i: { ref: string; method: "bank" | "raast" }) {
  const refNorm = normaliseRef(i.ref);
  if (!refNorm || refNorm.length < 5) throw new AppError("bad_ref", "Enter the transaction ID from your receipt. It has at least 5 letters or numbers.");
  return withSystem(async (tx) => {
    const s = await lockSub(tx, gymId);
    const inv = await lockInvoice(tx, gymId, invoiceId);
    if (inv.status === "submitted") throw new AppError("already_submitted", "This invoice already has a transaction ID and is waiting for our check.", 409);
    if (inv.status !== "open") throw new AppError("not_open", inv.status === "paid" ? "This invoice is already paid." : "This invoice was cancelled. There's nothing to pay.", 409);
    await tx`update invoices set status = 'submitted', method = ${i.method}, ref = ${i.ref.trim()}, ref_norm = ${refNorm}, submitted_at = app_now(), submitted_name = ${who.actor}, sent_back_reason = '' where id = ${inv.id}`.catch(refUsed);
    await setStatus(tx, s, await statusNow(tx, s));
    await audit({ ...who, tx, gymId }, "Paid GymDost invoice", `${inv.number} · ${pkr(inv.amount)} · transaction ${i.ref.trim()} · waiting for GymDost to check`, "invoice", inv.number);
  });
}

export interface PaidBy { by: string; userId?: string | null; method?: string; ref?: string | null; provider?: string; providerRef?: string; test?: boolean }
/** Marks an invoice paid and opens the gym again at once if this was what held it. */
export async function markPaid(tx: Tx, invoiceId: string, p: PaidBy): Promise<{ gymId: string; number: string; reopened: boolean }> {
  const gymId = await invoiceGym(tx, invoiceId);
  const s = await lockSub(tx, gymId);
  const inv = await lockInvoice(tx, gymId, invoiceId);
  if (inv.status === "paid") throw new AppError("already_paid", "This invoice is already paid.", 409);
  if (inv.status === "void") throw new AppError("void", "This invoice was cancelled.", 409);
  const ref = p.ref?.trim() || inv.ref;
  await tx`update invoices set status = 'paid', paid_at = app_now(), marked_by = ${p.by}, method = ${p.method ?? inv.method ?? "bank"}, ref = ${ref}, ref_norm = ${normaliseRef(ref)},
    provider = ${p.provider ?? null}, provider_ref = ${p.providerRef ?? null}, test_money = ${!!p.test}, sent_back_reason = '' where id = ${inv.id}`.catch(refUsed);
  const was = s.status;
  await setStatus(tx, s, await statusNow(tx, s));
  const reopened = was === "suspended" && s.status !== "suspended";
  if (reopened && inv.periodEnd <= s.today) {
    // They were stopped past the end of the month on the invoice: the month they've now paid for starts today.
    const end = addMonths(s.today, 1);
    await tx`update invoices set period_start = ${s.today}, period_end = ${end}, note = 'Your paid month started on the day you paid.' where id = ${inv.id}`;
    await tx`update subscriptions set anchor_day = ${dayOf(s.today)}, current_period_start = ${s.today}, current_period_end = ${end} where gym_id = ${gymId}`;
  }
  await audit({ tx, gymId, userId: p.userId, actor: p.by }, "GymDost invoice paid", `${inv.number} · ${pkr(inv.amount)}${p.test ? " · TEST MONEY" : ""}${inv.status === "submitted" && p.provider ? ` · also had transaction ${inv.ref}` : ""}${reopened ? " · everything works again" : ""}`, "invoice", inv.number);
  return { gymId, number: inv.number, reopened };
}

/** GymDost couldn't find the transfer. The owner gets at least 3 more days before anything stops. */
export async function sendBack(tx: Tx, invoiceId: string, who: Who, reason: string) {
  const gymId = await invoiceGym(tx, invoiceId);
  const s = await lockSub(tx, gymId);
  const inv = await lockInvoice(tx, gymId, invoiceId);
  if (inv.status !== "submitted") throw new AppError("not_waiting", "This invoice isn't waiting for a check.", 409);
  const due = s.status === "suspended" ? inv.dueDate : [inv.dueDate, addDays(s.today, 3 - PRICING.suspendAfterDays)].sort()[1];
  await tx`update invoices set status = 'open', ref = null, ref_norm = null, method = null, submitted_at = null, submitted_name = null, due_date = ${due}, sent_back_reason = ${reason} where id = ${inv.id}`;
  await setStatus(tx, s, await statusNow(tx, s));
  await audit({ ...who, tx, gymId }, "GymDost couldn't find a transfer", `${inv.number} · transaction ${inv.ref} · ${reason}`, "invoice", inv.number);
  return { gymId, number: inv.number as string, mails: await ownerMail(tx, s, `We couldn't find your transfer for ${inv.number}`, `Reason: ${reason}\nPlease check the transaction ID and enter it again.`) };
}

/** Cancels an invoice that shouldn't have been made. */
export async function voidInvoice(tx: Tx, invoiceId: string, who: Who, reason: string) {
  const gymId = await invoiceGym(tx, invoiceId);
  const s = await lockSub(tx, gymId);
  const inv = await lockInvoice(tx, gymId, invoiceId);
  if (!["open", "submitted"].includes(inv.status)) throw new AppError("not_open", "Only an unpaid invoice can be cancelled.", 409);
  await tx`update invoices set status = 'void', note = ${reason} where id = ${inv.id}`;
  await setStatus(tx, s, await statusNow(tx, s));
  if (s.status !== "cancelled" && s.currentPeriodEnd && s.currentPeriodEnd < s.today) await restFrom(tx, s);
  await audit({ ...who, tx, gymId }, "GymDost invoice cancelled", `${inv.number} · ${pkr(inv.amount)} · ${reason}`, "invoice", inv.number);
  return { gymId, number: inv.number as string };
}
/** After a stop, the next month begins today instead of charging for the time in between. */
async function restFrom(tx: Tx, s: Sub) {
  await tx`update subscriptions set current_period_end = ${s.today}, anchor_day = ${dayOf(s.today)} where gym_id = ${s.gymId}`;
  Object.assign(s, { currentPeriodEnd: s.today, anchorDay: dayOf(s.today) });
}

/** Handles a checked message from an online company. The same message again does nothing. */
export async function handleEvent(provider: { name: string; test: boolean }, ev: BillingEvent) {
  return withSystem(async (tx) => {
    const [inv] = await tx`select id, gym_id from invoices where id::text = ${ev.invoiceId}`;
    if (inv) await lockSub(tx, inv.gymId);
    const [cur] = inv ? await tx`select status, amount from invoices where id = ${inv.id}` : [];
    const outcome = ev.kind !== "paid" ? "ignored" : !cur ? "no_invoice" : cur.status === "void" ? "void" : cur.status === "paid" ? "already_paid"
      : ev.amount !== cur.amount || ev.currency !== "PKR" ? "wrong_amount" : "paid";
    const [first] = await tx`insert into billing_events (provider, event_id, gym_id, invoice_id, kind, amount, payment_ref, outcome, received_at)
      values (${provider.name}, ${ev.eventId}, ${inv?.gymId ?? null}, ${inv?.id ?? null}, ${ev.kind}, ${ev.amount}, ${ev.paymentRef}, ${outcome}, app_now()) on conflict do nothing returning outcome`;
    if (!first) return { duplicate: true };
    if (outcome === "paid") await markPaid(tx, inv.id, { by: provider.test ? "Test payment" : "Online payment", method: "online", ref: ev.paymentRef, provider: provider.name, providerRef: ev.paymentRef, test: provider.test });
    return { outcome };
  });
}

export async function receiveWebhook(name: string, raw: string, headers: Headers) {
  const p = onlineProvider();
  if (!p || p.name !== name) throw notFound("Page");
  return handleEvent(p, p.readWebhook(raw, headers));
}
/** Starts an online payment for one unpaid invoice and returns where to send the owner. */
export async function startOnlinePayment(gymId: string, invoiceId: string) {
  const p = onlineProvider();
  if (!p) throw new AppError("no_online", "Online payment isn't available yet. Pay by bank transfer or Raast.", 404);
  const inv = await withSystem((tx) => lockInvoice(tx, gymId, invoiceId));
  if (inv.status !== "open") throw new AppError("not_open", "This invoice doesn't need a payment.", 409);
  return p.startPayment({ invoiceId, number: inv.number, amount: inv.amount, returnUrl: `${env.appUrl}/app/billing` });
}

/* ---------- what the owner can change ---------- */
export async function requestPlan(gymId: string, who: Who, plan: BillingPlan) {
  return withSystem(async (tx) => {
    const s = await lockSub(tx, gymId);
    if (s.status === "cancelled") throw new AppError("cancelled", "Start your plan again first.");
    if (plan === (s.nextPlan ?? s.plan)) return;
    if (plan === "starter") {
      const n = await countActive(tx, gymId);
      if (n > PRICING.starter.maxMembers) throw new AppError("too_many", `Starter is for up to ${PRICING.starter.maxMembers} active members. You have ${n}.`);
      const [d] = await tx`select name from devices where gym_id = ${gymId} and active limit 1`;
      if (d) throw new AppError("door_in_use", `Starter doesn't include the fingerprint door. Switch off "${d.name}" under Door & check-ins first.`);
    }
    // More features open at once; the price changes with the next invoice. Moving down waits for the next invoice.
    if (plan === "standard" || trialRunning(s)) await tx`update subscriptions set plan = ${plan}, next_plan = null, updated_at = app_now() where gym_id = ${gymId}`;
    else await tx`update subscriptions set next_plan = ${plan === s.plan ? null : plan}, updated_at = app_now() where gym_id = ${gymId}`;
    await audit({ ...who, tx, gymId }, "Changed GymDost plan", `To ${PLAN_LABEL[plan]}${plan === "starter" && !trialRunning(s) && plan !== s.plan ? " from the next invoice" : ""}`);
  });
}

export async function cancelPlan(gymId: string, who: Who, reason: string) {
  await withSystem(async (tx) => {
    const s = await lockSub(tx, gymId);
    if (s.status === "cancelled") throw new AppError("cancelled", "This plan has already ended.");
    if (s.cancelAtPeriodEnd) return;
    await tx`update subscriptions set cancel_at_period_end = true, cancel_reason = ${reason}, updated_at = app_now() where gym_id = ${gymId}`;
    await audit({ ...who, tx, gymId }, "Cancelled GymDost", `Ends ${s.currentPeriodEnd ?? todayIn(s.timezone, new Date(s.trialEndsAt))}${reason ? ` · ${reason}` : ""}`);
  });
  await deliver((await withSystem((tx) => advance(tx, gymId))).mails); // a stopped gym past its month ends straight away
}

/** Undo a cancellation, or come back after one. Says whether an old invoice has to be paid first. */
export async function restartPlan(gymId: string, who: Who): Promise<{ payFirst: boolean }> {
  const r = await withSystem(async (tx) => {
    const s = await lockSub(tx, gymId);
    if (s.paused) throw new AppError("paused", "GymDost has paused this gym. Contact us first.", 403);
    if (s.status !== "cancelled") {
      if (s.cancelAtPeriodEnd) {
        await tx`update subscriptions set cancel_at_period_end = false, cancel_reason = '', updated_at = app_now() where gym_id = ${gymId}`;
        await audit({ ...who, tx, gymId }, "Kept GymDost", "The cancellation was taken back");
      }
      return { payFirst: false, mails: [] as Mail[] };
    }
    const [owed] = await tx`select 1 from invoices where gym_id = ${gymId} and status in ('open','submitted') limit 1`;
    await tx`update subscriptions set cancel_at_period_end = false, cancel_reason = '' where gym_id = ${gymId}`;
    if (owed) {
      await setStatus(tx, s, "suspended");
      // It may not be 10 days late yet; it has to be paid before a new start either way.
      await tx`update invoices set due_date = least(due_date, ${addDays(s.today, -PRICING.suspendAfterDays - 1)}::date) where gym_id = ${gymId} and status in ('open','submitted')`;
      await audit({ ...who, tx, gymId }, "Asked to start GymDost again", "An earlier invoice has to be paid first");
      return { payFirst: true, mails: [] as Mail[] };
    }
    s.anchorDay = dayOf(s.today);
    await setStatus(tx, s, "active");
    const mails = await issueInvoice(tx, s, s.today);
    await audit({ ...who, tx, gymId }, "Started GymDost again", PLAN_LABEL[s.plan]);
    return { payFirst: false, mails };
  });
  await deliver(r.mails);
  return { payFirst: r.payFirst };
}

/* ---------- platform admin ---------- */
/** More trial days. If the trial was over and nothing was ever paid, its unpaid invoice is cancelled too. */
export async function extendTrial(tx: Tx, gymId: string, who: Who, days: number) {
  const s = await lockSub(tx, gymId);
  const inv = await tx`select status from invoices where gym_id = ${gymId} and status <> 'void'`;
  if (inv.some((i) => i.status === "paid")) throw new AppError("paying", "This gym has already paid an invoice, so it has no trial to extend.");
  if (inv.some((i) => i.status === "submitted")) throw new AppError("waiting", "Check the transfer this gym has sent first.");
  await tx`update invoices set status = 'void', note = 'Free trial extended' where gym_id = ${gymId} and status = 'open'`;
  const [r] = await tx`update subscriptions set trial_ends_at = greatest(trial_ends_at, app_now()) + make_interval(days => ${days}), current_period_start = null, current_period_end = null, anchor_day = null,
    cancel_at_period_end = false, status = 'trialing', updated_at = app_now() where gym_id = ${gymId} returning trial_ends_at`;
  await audit({ ...who, tx, gymId }, "Extended the free trial", `+${days} days, now ends ${todayIn(s.timezone, new Date(r.trialEndsAt))}`);
  return r.trialEndsAt as string;
}
export async function pauseGym(tx: Tx, gymId: string, who: Who, reason: string) {
  await lockSub(tx, gymId);
  const r = await tx`update gyms set suspended = true, suspended_reason = ${reason} where id = ${gymId} and not suspended returning id`;
  if (!r.length) throw new AppError("already", "This gym is already paused.", 409);
  await audit({ ...who, tx, gymId }, "GymDost paused this gym", reason);
}
export async function unpauseGym(tx: Tx, gymId: string, who: Who, reason: string) {
  const s = await lockSub(tx, gymId);
  const r = await tx`update gyms set suspended = false, suspended_reason = '' where id = ${gymId} and suspended returning id`;
  if (!r.length) throw new AppError("not_paused", "This gym isn't paused by GymDost. An unpaid gym opens again when its invoice is marked paid.", 409);
  // Time spent paused isn't charged, and an invoice doesn't become overdue because of it.
  if (s.currentPeriodEnd && s.currentPeriodEnd < s.today) await restFrom(tx, s);
  if (!s.currentPeriodEnd && !trialRunning(s)) {
    s.trialEndsAt = now().toISOString();
    await tx`update subscriptions set trial_ends_at = ${s.trialEndsAt} where gym_id = ${gymId}`;
  }
  if (s.status !== "suspended") await tx`update invoices set due_date = greatest(due_date, ${addDays(s.today, 3)}::date) where gym_id = ${gymId} and status = 'open'`;
  await setStatus(tx, s, await statusNow(tx, s));
  await audit({ ...who, tx, gymId }, "GymDost opened this gym again", reason);
}

/* ---------- reading ---------- */
const INVOICE_COLS = (tx: Tx) => tx`id, number, plan, period_start, period_end, active_members, amount, status, issued_at, due_date, method, ref, submitted_at, sent_back_reason, paid_at, note, test_money`;

/** Runs inside the signed-in person's own limits (`tx` from gymRoute). */
export async function billingView(tx: Tx, gymId: string): Promise<BillingView> {
  const [s] = await tx`select b.*, g.timezone, g.suspended as paused, g.suspended_reason from subscriptions b join gyms g on g.id = b.gym_id where b.gym_id = ${gymId}`;
  const today = todayIn(s.timezone, now());
  const activeMembers = await countActive(tx, gymId);
  const nextOn: string = s.currentPeriodEnd ?? todayIn(s.timezone, new Date(s.trialEndsAt));
  const bill = await nextBill(tx, gymId, s.nextPlan ?? s.plan, activeMembers);
  const provider = onlineProvider();
  return {
    plan: s.plan, nextPlan: s.nextPlan, status: s.status, pausedReason: s.paused ? s.suspendedReason || "No reason given" : null,
    trialEndsAt: s.trialEndsAt, trialDaysLeft: s.status === "trialing" ? Math.max(0, diffDays(todayIn(s.timezone, new Date(s.trialEndsAt)), today)) : null,
    periodStart: s.currentPeriodStart, periodEnd: s.currentPeriodEnd, cancelAtPeriodEnd: s.cancelAtPeriodEnd, activeMembers,
    estimate: s.status === "cancelled" || s.cancelAtPeriodEnd ? null : { ...bill, on: nextOn < today ? today : nextOn },
    invoices: (await tx`select ${INVOICE_COLS(tx)} from invoices where gym_id = ${gymId} order by issued_at desc, number desc`) as unknown as Invoice[],
    payTo: payTo(), online: provider ? { label: provider.label, test: provider.test } : null,
  };
}

/**
 * For the parts that only some plans include. The door part calls this before a device is added or switched on.
 * During the trial everything is open.
 */
export async function requirePlanFeature(tx: Tx, gymId: string, feature: "door") {
  const [s] = await tx`select plan, status from subscriptions where gym_id = ${gymId}`;
  if (feature === "door" && s && s.status !== "trialing" && !DOOR_PLANS.includes(s.plan)) throw new AppError("plan", "The fingerprint door is part of the Standard plan. The owner can change the plan under Billing.", 402);
}
