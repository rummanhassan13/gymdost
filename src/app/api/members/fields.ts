import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { normalisePhone } from "@/lib/format";
import { text } from "@/server/http";
import { cleanText } from "@/server/receipts/parse";

const date = z.string().refine(isIsoDate, "use a real date like 2026-12-31");
const phone = z.string().max(30).nullable().transform((v, ctx) => {
  if (!v?.trim()) return null;
  const p = normalisePhone(v);
  if (!p) ctx.addIssue({ code: "custom", message: "enter a Pakistani mobile number like 0300 1234567" });
  return p;
});
/** What can be typed about a member. The same rules when adding and when changing. */
export const memberFields = z.object({
  name: z.string().max(300).transform((v) => cleanText(v, 120) ?? "").pipe(text(120, 2)),
  phone,
  gender: z.enum(["M", "F"]).nullable(),
  planId: z.uuid("choose a plan"),
  customPrice: z.number().int("use whole rupees").min(0).max(10_000_000).nullable(),
  trainerId: z.uuid().nullable(),
  joinDate: date,
  optIn: z.boolean(),
  lang: z.enum(["en", "roman", "ur"]),
  notes: text(1000),
});
export const newMemberFields = memberFields.extend({ dueDate: date }).partial().required({ name: true, planId: true });
