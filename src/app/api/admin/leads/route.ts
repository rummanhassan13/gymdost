import { userRoute } from "@/server/http";
import { listLeads } from "@/server/services/admin";

export const GET = userRoute(() => listLeads(), { admin: true });
