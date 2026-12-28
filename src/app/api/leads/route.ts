import { after } from "next/server";
import { z } from "zod";
import { normalisePhone } from "@/lib/format";
import { GYM_SIZES, publicPage, visitLine } from "@/lib/leads";
import { clientIp, rateLimit } from "@/server/auth";
import { AppError } from "@/server/errors";
import { publicRoute, text } from "@/server/http";
import { saveLead, tellTeam } from "@/server/services/leads";

/** One line of plain text, cut short instead of refused: a strange ad address must never cost us the request. */
const line = (max: number) => z.string().transform((s) => s.replace(/[\p{C}\p{Z}<>]+/gu, " ").trim().slice(0, max)).catch("");
const Visit = z.object({ source: line(60), medium: line(60), campaign: line(80), content: line(80), click: z.enum(["", "google", "facebook"]).catch(""), from: line(80), page: line(80).transform(publicPage) });

/** The "Book a demo" form on the website. `website` is a hidden box: people leave it empty, form-filling bots don't. */
export const POST = publicRoute(async (r) => {
  const b = await r.body(z.object({
    name: text(120, 2), gym: text(120, 1), phone: text(30, 1), email: text(200).default(""), city: text(80).default(""), note: text(1000).default(""),
    members: z.enum(["", ...Object.keys(GYM_SIZES)] as ["", ...(keyof typeof GYM_SIZES)[]]).default(""), visit: Visit.optional().catch(undefined), website: z.string().max(2000).default(""),
  }));
  await rateLimit(`lead-ip:${await clientIp()}`, 10, 3600);
  if (b.website) return; // say thanks, save nothing
  const phone = normalisePhone(b.phone);
  if (!phone) throw new AppError("bad_phone", "Enter a Pakistani mobile number, like 0300 1234567.");
  if (b.email && !z.email().safeParse(b.email).success) throw new AppError("bad_email", "Check the email address, or leave it empty.");
  const lead = { name: b.name, gym: b.gym, phone, email: b.email, city: b.city, members: b.members, note: b.note, source: b.visit ? visitLine(b.visit) : "" };
  const what = await saveLead(lead);
  if (what !== "same") after(() => tellTeam(lead, what)); // the visitor doesn't wait for the email
});
