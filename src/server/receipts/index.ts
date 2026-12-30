import "server-only";
import { rateLimit } from "../auth";
import { noteCall } from "../outside";
import { aiConfigured, readWithAi } from "./ai";
import { prepare, readText } from "./ocr";
import { parseReceipt, type ReceiptValues } from "./parse";

export type { ReceiptValues } from "./parse";
export interface ReadContext { gymId: string; today: string; timezone: string }
/** Something that can read a receipt. Returns null when it isn't available right now, throws when it failed. */
export interface ReceiptReader { name: "text" | "ai"; read(bytes: Uint8Array, c: ReadContext): Promise<ReceiptValues | null> }

const free: ReceiptReader = {
  name: "text",
  async read(bytes, c) {
    const r = await readText(bytes);
    return parseReceipt(r.text, { today: c.today, timezone: c.timezone, ocr: r.confidence });
  },
};
const ai: ReceiptReader = {
  name: "ai",
  async read(bytes, c) {
    if (!aiConfigured()) return null;
    // A cap per gym and day, so nobody can run up the bill by uploading pictures.
    try { await rateLimit(`ai-read:${c.gymId}:${c.today}`, Number(process.env.AI_DAILY_LIMIT || 100), 86_400); } catch { return null; }
    const picture = await prepare(bytes, { format: "jpeg" });
    try { const v = await readWithAi(picture, c); noteCall("receipts", true); return v; } catch (e) {
      noteCall("receipts", false, /^AI reader (answered \d{3})$/.exec((e as Error).message)?.[1] ?? "gave no usable answer");
      throw e;
    }
  },
};

/** The AI reader first when it is switched on, then the free one. Typing by hand always works, whatever happens here. */
export async function readReceipt(bytes: Uint8Array, c: ReadContext): Promise<{ by: ReceiptReader["name"]; values: ReceiptValues }> {
  const first = await ai.read(bytes, c).catch((e) => { console.error("[ai reader]", (e as Error).message); return null; });
  if (first && (first.amount || first.txnId)) return { by: "ai", values: first };
  return { by: "text", values: (await free.read(bytes, c))! };
}
