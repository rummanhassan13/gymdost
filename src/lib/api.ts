"use client";
import useSWR, { mutate, type SWRConfiguration } from "swr";
import { leave } from "./leave";
import { toast } from "./toast";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public data?: any) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown, opts?: { keepalive?: boolean }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      ...opts,
      headers: body !== undefined && !(body instanceof FormData) ? { "content-type": "application/json" } : undefined,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "offline", "No connection. Check the internet and try again.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    // Signed out from somewhere else, or too long unused. A wrong password is also a 401, and that one is for the form to show.
    if (res.status === 401 && (!json || json.error?.code === "signed_out") && /^\/(app|admin)(\/|$)/.test(location.pathname)) leave(`/login?next=${encodeURIComponent(location.pathname)}`);
    throw new ApiError(res.status, json?.error?.code ?? "error", json?.error?.message ?? "Something went wrong. Try again.", json?.error?.data);
  }
  return json as T;
}

export const api = {
  get: <T,>(p: string) => call<T>("GET", p),
  /** `keepalive` finishes the request even if the page is left at that moment. */
  post: <T,>(p: string, body: unknown = {}, opts?: { keepalive?: boolean }) => call<T>("POST", p, body, opts),
  patch: <T,>(p: string, body: unknown = {}) => call<T>("PATCH", p, body),
  put: <T,>(p: string, body: unknown = {}) => call<T>("PUT", p, body),
  del: <T,>(p: string) => call<T>("DELETE", p),
};

/** Reads a path and keeps it fresh. Pass null to wait. */
export function useApi<T>(path: string | null, opts?: SWRConfiguration<T>) {
  const r = useSWR<T, ApiError>(path, api.get as (p: string) => Promise<T>, { keepPreviousData: true, revalidateOnFocus: true, ...opts });
  return { data: r.data, error: r.error, loading: r.isLoading, reload: r.mutate };
}

/** Refreshes everything on screen whose path starts with one of these (default: all of the gym's data). */
export const refresh = (...prefixes: string[]) =>
  mutate((k) => typeof k === "string" && (prefixes.length ? prefixes.some((p) => k.startsWith(p)) : k.startsWith("/api/")));

/** Runs an action, shows its error as a toast, then refreshes. Resolves to undefined when it failed. */
export async function act<T>(fn: () => Promise<T>, ok?: { title: string; body?: string } | ((r: T) => { title: string; body?: string })): Promise<T | undefined> {
  try {
    const r = await fn();
    if (ok) toast({ tone: "ok", ...(typeof ok === "function" ? ok(r) : ok) });
    void refresh();
    return r;
  } catch (e) {
    toast({ tone: "warn", title: e instanceof ApiError ? e.message : "Something went wrong. Try again." });
    if (!(e instanceof ApiError)) console.error(e);
    return undefined;
  }
}
