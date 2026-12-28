import { keepSignedIn } from "@/server/auth";
import { AppError } from "@/server/errors";
import { userRoute } from "@/server/http";

/** The installed phone app calls this once each time it opens, to stay signed in. `kept` is false for people who always get the short life. */
export const POST = userRoute(async (r) => {
  // Every browser says where a POST comes from. One that doesn't isn't the app.
  if (!r.req.headers.get("origin")) throw new AppError("bad_origin", "This only works from the app.", 403);
  return { kept: await keepSignedIn(r.session) };
});
