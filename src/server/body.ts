import "server-only";
import { AppError } from "./errors";

/** The most an ordinary request may send. Uploads and imports name their own limit. */
export const MAX_JSON = 256 * 1024;

/** Reads what was sent, and stops as soon as it is over the limit, whatever its header said. */
export async function readBody(req: Request, max = MAX_JSON, message = "That's too much to send at once. Split it into smaller parts."): Promise<Buffer> {
  const tooBig = () => new AppError("too_big", message, 413);
  if (Number(req.headers.get("content-length") ?? 0) > max) throw tooBig();
  const parts: Uint8Array[] = [];
  let n = 0;
  for await (const p of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    if ((n += p.byteLength) > max) throw tooBig();
    parts.push(p);
  }
  return Buffer.concat(parts);
}
