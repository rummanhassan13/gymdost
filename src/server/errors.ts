/** An error whose message is safe and useful to show to the person using the app. */
export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public data?: unknown) {
    super(message);
  }
}
export const notFound = (what: string) => new AppError("not_found", `${what} not found`, 404);
export const forbidden = (m = "Your role can't do this. Ask the owner or manager.") => new AppError("forbidden", m, 403);
