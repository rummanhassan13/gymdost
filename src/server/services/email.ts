import "server-only";

/**
 * Email goes through Resend's HTTP API when RESEND_API_KEY and EMAIL_FROM are set.
 * Without them nothing is sent and the message is only noted in the server log (without its link in production).
 */
export const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
export async function sendEmail(m: { to: string; subject: string; text: string }) {
  if (!emailReady()) {
    console.warn(process.env.NODE_ENV === "production" ? `[email] not set up; skipped "${m.subject}"` : `[email] to ${m.to}: ${m.subject}\n${m.text}`);
    return false;
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [m.to], subject: m.subject, text: m.text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) console.error("[email]", r.status, (await r.text()).slice(0, 300));
  return r.ok;
}
