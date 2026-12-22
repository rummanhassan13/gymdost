import { userRoute } from "@/server/http";
import { adminLog } from "@/server/services/admin";

export const GET = userRoute(() => adminLog(), { admin: true });
