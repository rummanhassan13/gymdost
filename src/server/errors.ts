/** An error whose message is safe and useful to show to the person using the app. */
export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public data?: unknown) {
    super(message);
  }
}
/** Writes an error to the server log. A database refusal carries a copy of the row in `detail`: names, numbers, password hashes. That part stays out. */
export function logError(where: string, e: unknown) {
  const x = e as Error & { severity?: string; code?: string; table_name?: string; constraint_name?: string };
  if (x?.severity && x.code) console.error(where, `${x.stack ?? x.message}\n  code ${x.code}, table ${x.table_name ?? "-"}, constraint ${x.constraint_name ?? "-"}`);
  else console.error(where, e);
}
export const notFound = (what: string) => new AppError("not_found", `${what} not found`, 404);
export const forbidden = (m = "Your role can't do this. Ask the owner or manager.") => new AppError("forbidden", m, 403);
