import { gymRoute } from "@/server/http";
import { reopenInboxItem } from "@/server/services/inbox";

export const POST = gymRoute(["owner", "manager", "receptionist"], (c) => reopenInboxItem(c, c.params.id));
