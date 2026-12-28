import { withSystem } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { userRoute } from "@/server/http";

/** Signs out one of your own devices. Somebody else's answers exactly like one that doesn't exist. */
export const DELETE = userRoute(async ({ session, params }) => {
  if (params.id === session.id) throw new AppError("this_device", "This is the device you're using. Use Sign out for it.");
  const gone = await withSystem((tx) => tx`delete from sessions where id = ${params.id} and user_id = ${session.userId} and id <> ${session.id} returning id`);
  if (!gone.length) throw notFound("Device");
});
