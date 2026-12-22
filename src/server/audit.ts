import "server-only";
import type { Tx } from "./db";

/** Writes one line in the record of who did what. It can't be edited or deleted afterwards. */
export async function audit(c: { tx: Tx; gymId: string; userId?: string | null; actor: string }, action: string, detail = "", entity?: string, entityId?: string) {
  await c.tx`insert into audit (gym_id, at, user_id, actor, action, detail, entity, entity_id)
    values (${c.gymId}, app_now(), ${c.userId ?? null}, ${c.actor}, ${action}, ${detail}, ${entity ?? null}, ${entityId ?? null})`;
}
