# How Nafaro is built

One Next.js app, one Postgres database, one small Cloudflare Worker.

| Part | Where | What it does |
| --- | --- | --- |
| Screens and API | `src/app` | Next.js. Runs on Vercel or as an ordinary Node server |
| Business rules | `src/server/services` | The only place data changes |
| Shared rules | `src/lib` | Dates, renewal arithmetic, types, message wording. Used by server and screens |
| Database | `db/migrations` | Plain SQL. Row-level security separates the gyms |
| Clock | `src/server/jobs` | Reminders, summaries, billing. Started by `/api/jobs/tick` |
| Website chat | `src/server/chat` | Written answers (`ready.ts`), or an AI when one is set up. Whatever the AI writes goes through `check.ts` first |
| Phone app | `src/components/phone` | Under 1024 px the dashboard is an app people install. How that works: `docs/PHONE-APP.md` |
| Gateway | `gateway/` | Cloudflare Worker: takes door devices' plain-HTTP calls and starts the clock |

## Rules everyone follows

1. **A gym's data is only touched through `gymRoute`** (`src/server/http.ts`). It opens one transaction as the signed-in person under the `gymdost_app` role, so the database refuses another gym's rows even if a query forgets to filter. Use `c.tx` for every query in it.
2. **`withSystem` skips those limits.** Only sign-in, jobs, webhooks, door devices, public member links and the platform admin area use it, and every query there filters by `gym_id` by hand.
3. **`roles` in `gymRoute` gives a clear message; the database policy is the real limit.** Change both. `CAN` in `src/lib/types.ts` drives the buttons.
4. **Dates are strings.** `YYYY-MM-DD` in the gym's time zone; use `src/lib/dates.ts`. "Today" is `c.today` on the server and `useToday()` on screens, never `new Date()`. For the current moment use `now()` from `src/server/clock.ts`, or `app_now()` in SQL, so tests can move the clock.
5. **Status and door access come from the `member_state` view.** Don't work them out again.
6. **Money goes through `recordPayment` and `reversePayment`.** Payments are never edited or deleted. Whole rupees only.
7. **Anything that changes data writes one `audit` line** in plain words.
8. **Errors people can fix are `AppError`** with a sentence they can act on. Anything else becomes a general message and a server log line.
9. **Screens** use `useApi(path)` to read and `act(() => api.post(...), { title })` to change; `act` shows errors and refreshes. Use the pieces in `src/components/ui.tsx`. No browser storage for gym data.
10. **What a caller sends is read before the transaction opens**, never inside it: slow phones would hold the few database connections. `gymRoute` does this; a route that takes more than 256 KB sets `maxBody`. Addresses for limits come from `clientIp()`, never straight from a header.
11. **Applied migrations never change.** Add a new numbered file.
12. **No secrets, real people or real numbers in the repository.** It is public.

## Tests

`npm test` creates an empty database, applies the migrations, starts the app and talks to it over HTTP. See `tests/helpers/global.ts` for the settings and `tests/helpers/client.ts` for `newGym()`, which signs up a gym and invites staff. `tests/month.test.ts` runs two gyms for seven weeks and checks every number against books of its own; `tests/joined-screens.test.tsx` opens every screen on the real app for each role. `tests/server-package.test.ts` checks the file made by `scripts/package-server.sh` and only runs when asked; its first lines say how.
