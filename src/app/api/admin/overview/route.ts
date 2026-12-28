import { userRoute } from "@/server/http";
import { overview } from "@/server/services/admin";

export const GET = userRoute(() => overview(), { admin: true });
