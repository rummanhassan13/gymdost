import "server-only";
import { logError } from "../errors";
import { handleDevice } from "./door";

/** Machines only understand "a clean 2xx" or "try again later", in plain text. */
export async function toDevice(req: Request, args: { params: Promise<{ path: string[]; key?: string }> }) {
  try {
    const p = await args.params;
    return await handleDevice(req, p.path, p.key ?? null);
  } catch (e) {
    logError("[door]", e);
    return new Response("ERROR", { status: 500, headers: { "content-type": "text/plain" } });
  }
}
