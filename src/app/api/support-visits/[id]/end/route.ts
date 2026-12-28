import { gymRoute } from "@/server/http";
import { endVisitAsOwner } from "@/server/services/admin";

export const POST = gymRoute(["owner"], async (c) => { await endVisitAsOwner(c.gymId, { userId: c.userId, actor: c.actor }, c.params.id); }, { whenLocked: true });
