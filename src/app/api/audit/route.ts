import { gymRoute } from "@/server/http";
import { auditPage } from "@/server/services/reports";

export const GET = gymRoute(["owner", "manager"], (c) => auditPage(c, { before: Number(c.query.get("before")) || null, q: c.query.get("q")?.slice(0, 80) }));
