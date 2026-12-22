import "server-only";
import { readWaiting } from "../services/inbox";

/** Reads payment screenshots that the upload itself didn't get to, and retries ones that failed or got stuck. */
export const run = () => readWaiting();
