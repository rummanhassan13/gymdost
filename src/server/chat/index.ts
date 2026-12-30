import "server-only";
import type { ChatReply, ChatStatus, ChatTurn } from "@/lib/chat";
import { todayIn } from "@/lib/dates";
import { rateLimit } from "../auth";
import { now } from "../clock";
import { AppError } from "../errors";
import { noteCall } from "../outside";
import { check } from "./check";
import { SYSTEM } from "./facts";
import { askAi, ChatAiError, provider } from "./provider";
import { around, read, readyText } from "./ready";

/**
 * The chat on the website. An AI answers when a key is set (provider.ts), otherwise our written answers do, and they
 * also step in whenever the AI can't. What visitors type is kept nowhere: not in the database and not in the log.
 */
export const chatStatus = (): ChatStatus => ({ mode: provider() ? "ai" : "ready" });

/** Messages one internet address may send. Many people can share one, for example on a mobile network. */
const PER_VISITOR = [{ key: "chat-ip", max: 12, seconds: 600, wait: "Wait about 10 minutes" }, { key: "chat-ip-day", max: 60, seconds: 86_400, wait: "Try again tomorrow" }];
export async function limitVisitor(ip: string) {
  for (const l of PER_VISITOR) {
    try { await rateLimit(`${l.key}:${ip}`, l.max, l.seconds); } catch (e) {
      if (!(e instanceof AppError)) throw e;
      throw new AppError("rate_limited", `That's a lot of questions from one place. ${l.wait}, or write to us under Book a demo.`, 429);
    }
  }
}

/** Counts one call before it is made, so nobody can run up the bill. False once the whole site's share for today is used. */
async function mayCall() {
  const set = Number(process.env.CHAT_DAILY_LIMIT?.trim() || 300);
  const max = Number.isFinite(set) ? Math.floor(set) : 300;
  if (max <= 0) return false;
  try { await rateLimit(`chat-ai:${todayIn("Asia/Karachi", now())}`, max, 86_400); return true; } catch (e) {
    if (e instanceof AppError) return false;
    throw e;
  }
}

/** The answer to the last turn. `wait` is only shorter in tests. */
export async function answer(turns: ChatTurn[], wait?: number): Promise<ChatReply> {
  const r = read(turns), more = around(r, turns);
  let about: "price" | undefined;
  const p = provider();
  if (p && (await mayCall())) {
    try {
      const said = await askAi(p, SYSTEM, turns, wait);
      noteCall("chat", true);
      const c = check(said.text, turns, said.cut);
      if (c.ok) return { text: c.text, mode: "ai", ...more };
      console.error("[chat] answer not used:", c.why);
      if (c.why === "price") about = "price";
    } catch (e) {
      const why = e instanceof ChatAiError ? e.message : (e as Error).name;
      noteCall("chat", false, why);
      console.error("[chat] AI", why);
    }
  }
  return { text: readyText(r, about), mode: "ready", ...(about && (!r.topic || r.members) ? around({ ...r, topic: "price", phone: false }, turns) : more) };
}
