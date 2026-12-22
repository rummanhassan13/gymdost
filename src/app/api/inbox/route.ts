import { after } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/server/auth";
import { AppError } from "@/server/errors";
import { gymRoute } from "@/server/http";
import { readUpload, UPLOAD } from "@/server/services/files";
import { addInboxItem, listInbox, readNow } from "@/server/services/inbox";

export const maxDuration = 60; // reading happens after the answer is sent

const DESK = ["owner", "manager", "receptionist"] as const;

export const GET = gymRoute([...DESK], async (c) => {
  const before = c.query.get("before") ?? undefined;
  if (before && !z.iso.datetime().safeParse(before).success) throw new AppError("bad_request", "That page of the list doesn't exist.");
  return listInbox(c.tx, c.gymId, { done: c.query.get("status") === "done", before });
});
/** Staff add a picture at the desk. */
export const POST = gymRoute([...DESK], async (c) => {
  await rateLimit(`inbox-upload:${c.gymId}`, 200, 3600); // one gym can't fill the storage or keep the reader from the others
  const { bytes, form } = await readUpload(c.req);
  const note = form.get("note");
  const r = await addInboxItem(c.tx, { gymId: c.gymId, via: "desk", bytes, fromName: `Added by ${c.actor}`, note: typeof note === "string" ? note : "" });
  after(() => readNow(r.id));
  return r;
}, UPLOAD);
