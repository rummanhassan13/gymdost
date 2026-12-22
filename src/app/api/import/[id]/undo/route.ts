import { gymRoute } from "@/server/http";
import { undoImport } from "@/server/services/importer";

export const POST = gymRoute(["owner", "manager"], (c) => undoImport(c, c.params.id));
