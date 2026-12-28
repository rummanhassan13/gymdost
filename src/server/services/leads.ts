import "server-only";
import { COMPANY } from "@/lib/company";
import { displayPhone } from "@/lib/format";
import { GYM_SIZES, type GymSize } from "@/lib/leads";
import { withSystem } from "../db";
import { rateLimit } from "../auth";
import { env } from "../env";
import { AppError, logError } from "../errors";
import { emailReady, sendEmail } from "./email";

export interface NewLead { name: string; gym: string; phone: string; email: string; city: string; members: GymSize | ""; note: string; source: string }

/** Saves a request. Someone who presses twice, or corrects a mistake within a day, stays one lead. "same": nothing new to tell the team. */
export const saveLead = (l: NewLead): Promise<"new" | "changed" | "same"> => withSystem(async (tx) => {
  await tx`select pg_advisory_xact_lock(hashtext(${`lead:${l.phone}`}))`;
  const [old] = await tx`select id, name, gym, email, city, members, note from leads where phone = ${l.phone} and status = 'new' and created_at > app_now() - interval '1 day' order by created_at desc limit 1`;
  if (!old) {
    await tx`insert into leads (name, gym, phone, email, city, members, note, source, created_at) values (${l.name}, ${l.gym}, ${l.phone}, ${l.email}, ${l.city}, ${l.members}, ${l.note}, ${l.source}, app_now())`;
    return "new";
  }
  if ((["name", "gym", "email", "city", "members", "note"] as const).every((k) => old[k] === l[k])) return "same";
  // Where they came from the first time stays
  await tx`update leads set name = ${l.name}, gym = ${l.gym}, email = ${l.email}, city = ${l.city}, members = ${l.members}, note = ${l.note}, source = case when source = '' then ${l.source} else source end where id = ${old.id}`;
  return "changed";
});

/** Most notes to the team in a day. Email plans have a daily limit too, and a flood of made-up requests must not use up what password links need. */
export const MAX_MAILS_A_DAY = 40;

/** Tells the team by email, when email is set up. The request is already saved, so a failed email is only noted in the log. */
export async function tellTeam(l: NewLead, what: "new" | "changed") {
  if (!emailReady()) return;
  try { await rateLimit("lead-mail", MAX_MAILS_A_DAY, 86_400); } catch (e) {
    if (!(e instanceof AppError)) throw e;
    return console.error("[lead email] enough for today; the request is in the admin area");
  }
  const lines = [["Name", l.name], ["Mobile", displayPhone(l.phone)], ["Email", l.email], ["Gym", l.gym], ["City or area", l.city], ["Members", l.members && GYM_SIZES[l.members]], ["Note", l.note], ["Came from", l.source]];
  const sent = await sendEmail({
    to: process.env.LEADS_EMAIL || COMPANY.email, replyTo: l.email || undefined,
    subject: `${what === "new" ? "Demo request" : "Demo request changed"}: ${l.gym} (${l.name})`,
    text: `${what === "new" ? "Somebody asked for a demo on the website." : "Somebody corrected their demo request."}\n\n${lines.map(([k, v]) => `${k}: ${(v || "-").replace(/\s*\n\s*/g, "\n    ")}`).join("\n")}\n\nAll requests: ${env.appUrl}/admin/leads`,
  }).catch((e) => { logError("[lead email]", e); return true; });
  if (!sent) console.error("[lead email] not sent; the request is in the admin area");
}
