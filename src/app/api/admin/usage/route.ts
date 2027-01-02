import { userRoute } from "@/server/http";
import { usage } from "@/server/services/admin";

const USAGE_DAYS = [7, 30, 90];
export const GET = userRoute((r) => { const d = Number(r.query.get("days")); return usage(USAGE_DAYS.includes(d) ? d : 30); }, { admin: true });
