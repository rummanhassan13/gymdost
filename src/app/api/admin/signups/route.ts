import { userRoute } from "@/server/http";
import { listSignUps } from "@/server/services/admin";

export const GET = userRoute(() => listSignUps(), { admin: true });
