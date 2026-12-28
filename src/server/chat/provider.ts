import "server-only";
import type { ChatTurn } from "@/lib/chat";

/**
 * The AI company behind the chat, chosen by settings alone: "anthropic", "gemini", or "openai" for any service that
 * speaks OpenAI's chat/completions (Groq, OpenRouter, Cloudflare Workers AI, OpenAI itself).
 * It has its own key on purpose. ANTHROPIC_API_KEY switches on receipt reading, which sends members' receipts out:
 * nobody should turn that on by wanting a chat, or the other way round.
 */
interface Provider { kind: "anthropic" | "chat"; base: string; model: string; key: string; extra: Record<string, unknown> }
const WAIT_MS = 15_000;
const MAX_TOKENS = 1500; // the model's own thinking counts too

/** The chosen provider, or null when none is set up or a setting is missing. The chat then uses the written answers. */
export function provider(): Provider | null {
  const env = (k: string) => process.env[k]?.trim() ?? "";
  const name = env("CHAT_PROVIDER").toLowerCase(), key = env("CHAT_API_KEY");
  // Gemini and the others rename their models too often for a default to stay right, so CHAT_MODEL is needed there.
  const known: Record<string, { kind: Provider["kind"]; base: string; model: string }> = {
    anthropic: { kind: "anthropic", base: "https://api.anthropic.com", model: "claude-haiku-5-5" },
    gemini: { kind: "chat", base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "" },
    openai: { kind: "chat", base: "", model: "" },
  };
  const p = Object.hasOwn(known, name) ? known[name] : null;
  if (!p || !key) return null;
  const base = (env("CHAT_BASE_URL") || p.base).replace(/\/+$/, ""), model = env("CHAT_MODEL") || p.model;
  if (!base || !model) return null;
  // The key only travels encrypted, except to this machine. Test runs (movable clock) may only ever reach a stand-in here.
  const here = base.startsWith("http://127.0.0.1:");
  if (!here && (process.env.ALLOW_TEST_CLOCK === "1" || !base.startsWith("https://"))) return null;
  const extra = p.kind === "anthropic" ? {}
    : name === "gemini" ? { max_tokens: MAX_TOKENS, reasoning_effort: "low" }
    : new URL(base).hostname === "api.openai.com" ? { max_completion_tokens: MAX_TOKENS } : { max_tokens: MAX_TOKENS };
  return { kind: p.kind, base, model, key, extra };
}

/** Something went wrong with the AI. The message is written to the log, so it never holds anything a visitor or the AI wrote. */
export class ChatAiError extends Error {}

/** One answer from the AI, exactly as it wrote it. `cut` when it ran out of room. Throws ChatAiError. */
export async function askAi(p: Provider, system: string, turns: ChatTurn[], wait = WAIT_MS): Promise<{ text: string; cut: boolean }> {
  // Both kinds want a visitor first and the two sides taking turns
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  for (const t of turns) {
    const role = t.role === "visitor" ? "user" : "assistant", last = messages.at(-1);
    if (last?.role === role) last.content += `\n${t.text}`;
    else if (last || role === "user") messages.push({ role, content: t.text });
  }
  const [path, headers, body] = p.kind === "anthropic"
    ? ["/v1/messages", { "x-api-key": p.key, "anthropic-version": "2026-10-21" }, {
      model: p.model, max_tokens: MAX_TOKENS, output_config: { effort: "low" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], messages,
    }] as const
    : ["/chat/completions", { authorization: `Bearer ${p.key}` }, { model: p.model, ...p.extra, messages: [{ role: "system", content: system }, ...messages] }] as const;
  let j: any;
  try {
    const r = await fetch(p.base + path, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(wait),
      headers: { "content-type": "application/json", ...headers } as Record<string, string>, body: JSON.stringify(body),
    });
    if (!r.ok) throw new ChatAiError(`answered ${r.status}`);
    j = await r.json();
  } catch (e) {
    if (e instanceof ChatAiError) throw e;
    throw new ChatAiError((e as Error).name === "TimeoutError" ? "took too long" : (e as Error).name === "SyntaxError" ? "sent something unreadable" : "couldn't be reached");
  }
  let text: unknown, stop: unknown;
  if (p.kind === "anthropic") {
    stop = j?.stop_reason;
    text = Array.isArray(j?.content) ? j.content.filter((b: any) => b?.type === "text" && typeof b.text === "string").map((b: any) => b.text).join("") : null;
  } else {
    const c = j?.choices?.[0];
    stop = c?.message?.refusal ? "refusal" : c?.finish_reason;
    // Some open models write their thinking into the answer
    text = typeof c?.message?.content === "string" ? c.message.content.replace(/<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/gi, "") : null;
  }
  const cut = stop === "max_tokens" || stop === "length";
  if (!cut && stop !== "end_turn" && stop !== "stop") throw new ChatAiError(`stopped: ${/^[a-z_]{1,30}$/.test(String(stop)) ? stop : "no reason given"}`);
  if (typeof text !== "string" || !text.trim()) throw new ChatAiError("sent an empty answer");
  return { text, cut };
}
