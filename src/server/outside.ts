import "server-only";

/**
 * How the last call to each outside service went, for the admin area. A refused key or an unverified domain otherwise shows
 * only in the log: the chat falls back to its written answers and a demo request is saved all the same.
 * Kept in memory, so it starts empty after a restart. Never holds what anybody wrote, or a key.
 */
export type OutsideService = "chat" | "receipts" | "email";
export interface LastCall { at: string; ok: boolean; why: string }
const calls = ((globalThis as { nafaroCalls?: Partial<Record<OutsideService, LastCall>> }).nafaroCalls ??= {});
export const noteCall = (s: OutsideService, ok: boolean, why = "") => { calls[s] = { at: new Date().toISOString(), ok, why }; };
export const lastCall = (s: OutsideService): LastCall | null => calls[s] ?? null;
