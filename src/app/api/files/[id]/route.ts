import { notFound } from "@/server/errors";
import { gymRoute, toResponse } from "@/server/http";
import { fileBytes, readFile, type StoredFile } from "@/server/services/files";

/** The only way to see a stored picture: signed in, in the same gym, with a desk role. */
export const GET = async (req: Request, args: { params: Promise<{ id: string }> }) => {
  let file: StoredFile | null = null;
  const checked = await gymRoute(["owner", "manager", "receptionist"], async (c) => {
    file = await readFile(c.tx, c.gymId, c.params.id);
    if (!file) throw notFound("Picture");
  })(req, args);
  if (!file) return checked; // the refusal
  try {
    const f = file as StoredFile;
    const bytes = await fileBytes(f); // outside the transaction, so slow storage doesn't hold a database connection
    if (!bytes) throw notFound("Picture");
    return new Response(bytes as BodyInit, {
      headers: {
        "content-type": f.mime, "content-length": String(bytes.byteLength), "content-disposition": `inline; filename="receipt.${f.mime.split("/")[1].replace("jpeg", "jpg")}"`,
        "cache-control": "private, no-store" /* gone from the phone once signed out */, vary: "Cookie", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
        "cross-origin-resource-policy": "same-origin", "referrer-policy": "no-referrer",
      },
    });
  } catch (e) { return toResponse(e); }
};
