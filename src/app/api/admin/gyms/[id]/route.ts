import { userRoute } from "@/server/http";
import { gymDetail } from "@/server/services/admin";

export const GET = userRoute((r) => gymDetail(r.params.id), { admin: true });
