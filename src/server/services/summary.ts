import "server-only";
import { num } from "@/lib/format";
import type { Tx } from "../db";
import { dayNumbers } from "./reports";

/** Placeholder with the same name and arguments as the messages part's own file, which replaces it. */
export async function summaryText(tx: Tx, gymId: string, day: string): Promise<string> {
  const [g] = await tx`select name, timezone from gyms where id = ${gymId}`;
  const n = await dayNumbers({ tx, gymId, timezone: g.timezone, today: day });
  return `Aaj ka hisaab: ${g.name}\nPayments: ${n.paid}\nCash at desk: PKR ${num(n.cash)} · Raast, wallet, bank, card: PKR ${num(n.digital)}\nScreenshots waiting: ${n.inbox.pending}\nOverdue: ${n.overdue} (${n.paused} door paused)\nCheck-ins: ${n.visits}${n.blocked ? ` · turned away: ${n.blocked}` : ""}`;
}
