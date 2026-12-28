import "server-only";
import { env } from "./env";

/** The clock everything uses. Tests can move it (ALLOW_TEST_CLOCK=1) to run a gym's whole month in seconds. */
const g = globalThis as unknown as { __gdOffset?: number };

export function now(): Date {
  return new Date(Date.now() + (env.testClock ? (g.__gdOffset ?? 0) : 0));
}
export function setTestNow(at: Date | null) {
  if (!env.testClock) throw new Error("The test clock is off");
  g.__gdOffset = at ? at.getTime() - Date.now() : 0;
}
export const clockMoved = () => env.testClock && !!g.__gdOffset;
