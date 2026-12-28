import { userRoute } from "@/server/http";
import { loadMe } from "@/server/me";

export const GET = userRoute(({ session }) => loadMe(session));
