import "server-only";
import { fmtDate } from "@/lib/format";
import { fill, TEMPLATES } from "@/lib/templates";
import type { Lang, TemplateKey } from "@/lib/types";
import { idCode } from "../crypto";
import { env } from "../env";
import type { Actor } from "./members";

/** Link where a member sees their fee and uploads a receipt screenshot. No sign-in: the link itself is signed. */
export const payLink = (memberId: string) => `${env.appUrl}/p/${idCode(memberId, "pay")}`;

/** Message text in the member's language, from the gym's own wording if it has changed the standard one. */
export async function renderMessage(c: Pick<Actor, "tx" | "gymId">, memberId: string, key: TemplateKey, extra: Record<string, string | number> = {}, langOverride?: Lang) {
  const [m] = await c.tx`
    select m.name, m.phone, m.lang, m.opt_in, m.due_date, m.credit, s.price, g.name as gym, g.raast_id, g.account_title, g.grace_days
    from members m join member_state s on s.member_id = m.id join gyms g on g.id = m.gym_id where m.id = ${memberId} and m.gym_id = ${c.gymId}`;
  if (!m) return null;
  const lang = (langOverride ?? m.lang) as Lang;
  const [own] = await c.tx`select body from templates where gym_id = ${c.gymId} and key = ${key} and lang = ${lang}`;
  const amount = Math.max(0, m.price - m.credit);
  const vars = {
    name: m.name.split(" ")[0], gym: m.gym, date: fmtDate(m.dueDate), amount: amount.toLocaleString("en-PK"), raast: m.raastId || "—", title: m.accountTitle, grace: m.graceDays,
    link: payLink(memberId), ...extra,
  };
  return { phone: m.phone as string | null, optIn: m.optIn as boolean, lang, name: m.name as string, body: fill(own?.body ?? TEMPLATES[key][lang], vars) };
}

/** Puts one message on the staff's "to send" list. Returns null when the member has no phone or hasn't agreed to messages. */
export async function prepareMessage(c: Actor, memberId: string, key: TemplateKey, o: { extra?: Record<string, string | number>; dedupeKey?: string; automatic?: boolean } = {}): Promise<string | null> {
  const r = await renderMessage(c, memberId, key, o.extra);
  if (!r?.phone || !r.optIn) return null;
  const [row] = await c.tx`insert into messages ${c.tx({
    gymId: c.gymId, memberId, template: key, lang: r.lang, phone: r.phone, body: r.body, channel: "click", status: "todo",
    dedupeKey: o.dedupeKey ?? null, automatic: !!o.automatic, createdBy: o.automatic ? "GymDost" : c.actor,
  })} on conflict do nothing returning id`;
  return row?.id ?? null;
}

export const prepareReceipt = (c: Actor, p: { memberId: string; amount: number; until: string; short: number; receiptNo: number; paymentId: string }) =>
  prepareMessage(c, p.memberId, p.short > 0 ? "partial" : "confirmed", {
    extra: { amount: p.amount.toLocaleString("en-PK"), until: fmtDate(p.until, { day: "numeric", month: "short", year: "numeric" }), short: p.short.toLocaleString("en-PK"), receipt: p.receiptNo },
    dedupeKey: `receipt:${p.paymentId}`,
  });
