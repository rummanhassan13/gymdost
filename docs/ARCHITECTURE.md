# How Nafaro is built

One Next.js app, one Postgres database, one small Cloudflare Worker.

| Part | Where | What it does |
| --- | --- | --- |
| Screens and API | `src/app` | Next.js. Runs as an ordinary Node server: on Hostinger, in Docker, or on Vercel |
| Business rules | `src/server/services` | The only place data changes |
| Shared rules | `src/lib` | Dates, renewal arithmetic, types, message wording. Used by server and screens |
| Database | `db/migrations` | Plain SQL. Row-level security separates the gyms |
| Clock | `src/server/jobs` | Reminders, summaries, billing. Started by `/api/jobs/tick` |
| Website chat | `src/server/chat` | Written answers (`ready.ts`), or an AI when one is set up. Whatever the AI writes goes through `check.ts` first |
| Phone app | `src/components/phone` | Under 1024 px the dashboard is an app people install. How that works: `docs/PHONE-APP.md` |
| Going online | `.github/workflows/hostinger.yml`, `scripts/hostinger_ftp.py` | Puts `main` on Hostinger after the tests pass: `docs/HOSTINGER.md` |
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
11. **A gym is shut until it is activated.** `gyms.approval` is `waiting`, `open` or `declined`; `gymAccess` and the database's `my_role()` both refuse anything but `open`. Only `openGym` opens one, which also starts the free days. Nothing about a waiting gym has a `subscriptions` row.
12. **Applied migrations never change.** Add a new numbered file.
13. **No secrets, real people or real numbers in the repository.** It is public.

## Staying signed in

`src/server/auth.ts` holds all of it; `stillSignedIn` is the only place that says how long a sign-in lasts.

| Signed in on | Ends when unused for | Ends at the latest |
| --- | --- | --- |
| A browser, on a computer or a phone | 14 days | 30 days after signing in |
| The installed phone app | 60 days | 365 days after signing in |
| Any device of a platform admin | 14 days | 30 days after signing in |

- **How a sign-in becomes the app's.** `KeepSignedIn` calls `POST /api/account/app-session` once per opening, only from an installed app on something with a touch screen. The server answers with a new key. The session becomes the app's when that key is first used, and the old key stops two minutes later. Only a sign-in made in the last day can become the app's, because the server can't tell a phone from something that copied its key; an older one keeps 14 and 30 days until the person signs in again. Two windows asking at once are given the same key, and an answer that got lost changes nothing.
- **iPhones** copy Safari's cookies into the app when it is added to the Home Screen (iOS 17.2 and later), and keep them apart afterwards. Once the app has its new key, Safari on that phone has to sign in again. On Android the app and Chrome share one sign-in, so Chrome on that phone stays signed in too, and signing out of one signs out of both.
- **Access is looked up on every request**, never stored in the cookie. A new password, a used password link, "Sign out", "Sign out the others" and a disabled account end the session itself. Switching a staff member off, or a gym change, takes effect on the next request. Nothing about the long life changes that.
- **A lost phone.** Whoever can unlock the phone can open the app, for up to 60 days after it was last used and longer if they keep using it, a year after signing in at most. The person signs it out from any other device under My account, Signed-in devices, or changes their password, which signs out everything else. The owner can switch the person's access off in Settings at once, but the phone gets in again when access is switched back on, unless the person has used a new password link or signed the phone out first. For a shared desk computer nothing changed: 14 and 30 days. A shared phone or tablet with the app on it does get the long sign-in.
- **After signing out** nothing private stays readable: every answer and every page under `/app` is `no-store`, receipt pictures too; the sign-out answer also asks the browser to empty its cache (`Clear-Site-Data`); a page that Back brings back from the browser's memory stays covered until the server has said the person is still signed in (`useCheckOnReturn`). Signing out needs a connection, and says so when there is none.

## Tests

`npm test` creates an empty database, applies the migrations, starts the app and talks to it over HTTP. See `tests/helpers/global.ts` for the settings and `tests/helpers/client.ts` for `newGym()`, which signs up a gym and invites staff. `tests/month.test.ts` runs two gyms for seven weeks and checks every number against books of its own; `tests/joined-screens.test.tsx` opens every screen on the real app for each role. `tests/server-package.test.ts` checks the file made by `scripts/package-server.sh` and only runs when asked; its first lines say how.
