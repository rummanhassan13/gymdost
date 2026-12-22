import { after } from "next/server";
import { clientIp, rateLimit } from "@/server/auth";
import { AppError } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { readUpload } from "@/server/services/files";
import { feePage, readNow, uploadFromLink } from "@/server/services/inbox";

export const maxDuration = 60;

/* Phone networks put many people behind one address, so the limits per address are loose and the ones per link are tight. */
export const GET = publicRoute(async (r) => {
  await rateLimit(`pay-ip:${await clientIp()}`, 600, 600);
  const page = await feePage(r.params.code);
  if (!page) throw new AppError("bad_link", "This link doesn't work any more. Ask the gym for a new one.", 404);
  return page;
});
export const POST = publicRoute(async (r) => {
  await rateLimit(`pay-upload-ip:${await clientIp()}`, 100, 3600);
  if (!(await feePage(r.params.code))) throw new AppError("bad_link", "This link doesn't work any more. Ask the gym for a new one.", 404);
  await rateLimit(`pay-upload:${r.params.code}`, 12, 3600);
  const { bytes } = await readUpload(r.req);
  const { id, repeat } = await uploadFromLink(r.params.code, bytes);
  after(() => readNow(id));
  return { repeat, page: await feePage(r.params.code) };
});
