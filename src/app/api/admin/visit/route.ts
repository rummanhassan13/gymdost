import { userRoute } from "@/server/http";
import { endVisit } from "@/server/services/admin";

/** Ends the visit this admin is on. */
export const DELETE = userRoute(async (r) => { await endVisit(r.session); }, { admin: true });
