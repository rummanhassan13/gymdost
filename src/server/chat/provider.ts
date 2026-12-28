import "server-only";
import type { ChatTurn } from "@/lib/chat";

/**
 * The AI behind the chat: Claude, through Anthropic's API. CHAT_API_KEY alone switches it on.
 * It has its own setting on purpose. ANTHROPIC_API_KEY switches on receipt reading, which sends members' receipts out:
 * nobody should turn that on by wanting a chat, or the other way round. The same key may be typed into both.
 */
interface Provider { base: string; model: string; key: string }
const WAIT_MS = 15_000;
const MAX_TOKENS = 1500; // the model's own thinking counts too

/** The key and model, or null when no key is set. The chat then uses the written answers. */
export function provider(): Provider | null {
  const env = (k: string) => process.env[k]?.trim() ?? "";
  const key = env("CHAT_API_KEY"), standIn = env("CHAT_BASE_URL").replace(/\/+$/, "");
  // CHAT_BASE_URL is for a stand-in on this machine, so a wrong setting can't send the key elsewhere. Test runs (movable clock) may only reach that.
  const local = standIn.startsWith("http://127.0.0.1:");
  if (!key || (standIn && !local) || (!local && process.env.ALLOW_TEST_CLOCK === "1")) return null;
  return { base: standIn || "https://api.anthropic.com", model: env("CHAT_MODEL") || "claude-haiku-5-5", key };
}

/** Something went wrong with the AI. The message is written to the log, so it never holds anything a visitor or the AI wrote. */
export class ChatAiError extends Error {}

/** One answer from the AI, exactly as it wrote it. `cut` when it ran out of room. Throws ChatAiError. */
export async function askAi(p: Provider, system: string, turns: ChatTurn[], wait = WAIT_MS): Promise<{ text: string; cut: boolean }> {
  // The API wants a visitor first and the two sides taking turns
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  for (const t of turns) {
    const role = t.role === "visitor" ? "user" : "assistant", last = messages.at(-1);
    if (last?.role === role) last.content += `\n${t.text}`;
    else if (last || role === "user") messages.push({ role, content: t.text });
  }
  let j: any;
  try {
    const r = await fetch(`${p.base}/v1/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(wait),
      headers: { "content-type": "application/json", "x-api-key": p.key, "anthropic-version": "2026-10-21" },
      body: JSON.stringify({
        model: p.model, max_tokens: MAX_TOKENS,
        output_config: { effort: "low" }, // a little thinking, or none for an easy question: the quickest setting that still follows the rules
        // All notes go with every question, so they are kept warm at Anthropic: a repeat costs a tenth. For an hour and not
        // the usual 5 minutes, because visitors come one at a time: that costs a fraction of a cent more to store, and is
        // cheaper as soon as two visitors come in the same hour. Each use starts the hour again.
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }], messages,
      }),
    });
    if (!r.ok) throw new ChatAiError(`answered ${r.status}`);
    j = await r.json();
  } catch (e) {
    if (e instanceof ChatAiError) throw e;
    throw new ChatAiError((e as Error).name === "TimeoutError" ? "took too long" : (e as Error).name === "SyntaxError" ? "sent something unreadable" : "couldn't be reached");
  }
  const stop: unknown = j?.stop_reason, cut = stop === "max_tokens";
  if (!cut && stop !== "end_turn") throw new ChatAiError(`stopped: ${/^[a-z_]{1,30}$/.test(String(stop)) ? stop : "no reason given"}`);
  // Its thinking comes first, in blocks of their own
  const text = Array.isArray(j?.content) ? j.content.filter((b: any) => b?.type === "text" && typeof b.text === "string").map((b: any) => b.text).join("") : "";
  if (!text.trim()) throw new ChatAiError("sent an empty answer");
  return { text, cut };
}
