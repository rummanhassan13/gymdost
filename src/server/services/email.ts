import "server-only";
import { noteCall } from "../outside";

/**
 * Email goes through Resend's HTTP API when RESEND_API_KEY and EMAIL_FROM are set.
 * Without them nothing is sent and the message is only noted in the server log (without its link in production).
 */
export const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
/** Names people typed end up in subjects: a line break there would break the email. */
const oneLine = (s: string) => s.replace(/[\p{C}\p{Z}]+/gu, " ").trim().slice(0, 200);
export async function sendEmail(m: { to: string; subject: string; text: string; replyTo?: string }) {
  if (!emailReady()) {
    console.warn(process.env.NODE_ENV === "production" ? `[email] not set up; skipped "${m.subject}"` : `[email] to ${m.to}: ${m.subject}\n${m.text}`);
    return false;
  }
  let r: Response;
  try { r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "user-agent": "nafaro/1.0" }, // Resend turns away calls without a user-agent
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [m.to], subject: oneLine(m.subject), text: m.text, ...(m.replyTo ? { reply_to: m.replyTo } : {}) }),
    signal: AbortSignal.timeout(10_000),
  }); } catch (e) { noteCall("email", false, "couldn't be reached"); throw e; }
  noteCall("email", r.ok, r.ok ? "" : `answered ${r.status}`);
  if (!r.ok) console.error("[email]", r.status, (await r.text()).slice(0, 300));
  return r.ok;
}
