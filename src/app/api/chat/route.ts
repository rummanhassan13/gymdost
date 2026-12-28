import { z } from "zod";
import { CHAT, type ChatTurn } from "@/lib/chat";
import { clientIp } from "@/server/auth";
import { answer, chatStatus, limitVisitor } from "@/server/chat";
import { publicRoute, text } from "@/server/http";

export const maxDuration = 30; // the AI gets 15 seconds, then a written answer goes out

const Turn = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("visitor"), text: text(CHAT.maxText, 1) }),
  z.strictObject({ role: z.literal("nafaro"), text: text(2000, 1) }),
]);
const Body = z.strictObject({ turns: z.array(Turn).min(1).max(CHAT.maxTurns).refine((t: ChatTurn[]) => t.at(-1)?.role === "visitor", "the last message has to be the visitor's") });

/** Which kind of answers the chat gives today. */
export const GET = publicRoute(async () => chatStatus());
/** The website's chat: the conversation so far in, one answer out. Nothing of it is kept. */
export const POST = publicRoute(async (r) => {
  const { turns } = await r.body(Body);
  await limitVisitor(await clientIp());
  return answer(turns);
});
