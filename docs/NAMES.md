# Where the old name is still used

The product is called Nafaro. It was built under the name GymDost, and that name stays in the places below because changing it breaks something or needs a decision. Nobody using the website, the app, its emails or its printed pages sees any of them.

**Before the first launch most of these are cheap to change. After launch, leave the first group alone.**

## Changing these breaks a running system

| Where | Name | What a change needs |
| --- | --- | --- |
| Database schema (`db/migrations`, `src/server/db.ts`, `scripts/`, tests) | `gymdost` | A new migration with `alter schema … rename`, and every function that pins `search_path` made again. Applied migration files must never be edited: `scripts/migrate.ts` compares them |
| Database role | `gymdost_app` | `alter role … rename`, in the same release as `src/server/db.ts` and `scripts/restore.sh` |
| Encryption salt (`src/server/crypto.ts`, `src/server/billing/provider.ts`) | `gymdost` | **Don't change it once there is data.** Every encrypted value (2-step login secrets, for example) would become unreadable |
| Clock on Supabase (`scripts/on-deploy.ts`) | `gymdost_clock`, `gymdost-clock`, `gymdost-clock-tidy` | Remove the old jobs and the old secret first, or two clocks run |
| Answer to door machines (`src/server/services/door-protocol.ts`) | `ServerName=GymDost` | A test on a real ZKTeco machine. The machine reads it, people don't |

## Safe to change, with the setting on the other side

| Where | Name | What a change needs |
| --- | --- | --- |
| GitHub repository | `gymdost` | Rename it on GitHub, then check that Vercel still follows it |
| Vercel project and its address | `gymdost…` | A new project name or your own domain, and `APP_URL` set to it |
| Cloudflare Worker (`gateway/wrangler.toml`) | `gymdost-door` | Deploy under the new name, move the door address to it, delete the old one. Do it before any machine is connected |
| Worker's `user-agent` (`gateway/src/index.ts`) | `gymdost-gateway` | Nothing depends on it, except a test |
| Package, Docker image, server file and backup file names | `gymdost` | The same change in `docs/DEPLOY.md`, `.github/workflows/ci.yml` and any script of yours that looks for them |
| File storage bucket (`R2_BUCKET`) | your choice | Pick any name when you create it |
| Default author of a message (`messages.created_by`) | `GymDost` | A new migration with `alter column … set default`. The app always fills it in, so nobody sees the default |

## Settings to fill in with the new name

- `EMAIL_FROM`: the sender people see, such as `Nafaro <hello@your-domain>`.
- `BILLING_ACCOUNT_TITLE`: the name on your bank account, as it really is.
- `src/lib/company.ts`: the company's name and details, still to be confirmed.
