"use client";
/** Whether the person moved here from another screen of the app, so Back can really go back. Counted by the shell. */
let moves = 0, last: string | null = null;
export function walked(path: string) {
  if (last !== null && last !== path) moves++;
  last = path;
}
export const cameFrom = () => moves > 0;
