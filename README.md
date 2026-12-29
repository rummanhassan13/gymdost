# Nafaro

Gym management for gyms in Pakistan: members, fees and renewals, WhatsApp reminders sent with one tap, payment screenshots read and matched, fingerprint door and QR check-in, staff roles, a phone app, and billing for selling it to many gyms. Each gym's data is kept apart inside the database.

**Put it online:** [docs/HOSTINGER.md](docs/HOSTINGER.md), step by step and without a terminal.

## What is in it

| Who | Where | What |
| --- | --- | --- |
| Visitors | `/`, `/pricing`, `/security`, `/privacy`, `/terms` | The website, with a chat and a "Book a demo" form |
| Gym owner and staff | `/app` | Today, inbox, renewals, members, payments, requests, door, WhatsApp, import, billing, settings. On a phone it installs as an app: `/get-app` |
| Gym members | `/p/…`, `/c/…` | See the fee and send a receipt; check in with the QR code at the entrance |
| You | `/admin` | Gyms, invoices, demo requests, support visits, health |

Built with Next.js 16, React 19, TypeScript, Tailwind 4 and Postgres.

## Where things are

```
src/app          pages and the API (one folder per address)
src/components   what the pages are made of; phone/ is the phone app, landing/ the website
src/server       the business rules: services/, jobs/ (the clock), receipts/, billing/, chat/
src/lib          rules shared by server and screens: dates, prices, wording, company details
db/migrations    the database, as numbered SQL files. Applied ones never change
gateway          a small Cloudflare Worker for fingerprint machines
scripts          setting up, deploying, backups, the demo gym
tests, e2e       tests against a real database, and clicks through a real browser
docs             the guides below
```

## Run it on your computer

You need Node 22 and Postgres 15 or newer.

```
npm ci
cp .env.example .env.local        # set DATABASE_URL, APP_SECRET and GATEWAY_SECRET
export $(grep -v '^#' .env.local | xargs)
npm run db:migrate
npm run dev                       # http://localhost:3000, then /signup for a gym of your own
```

`npm run demo-gym -- --email demo@example.com` makes a made-up gym with about 140 members and 75 days of fees, visits and reminders, and prints its password. Add `--fresh` to make it again with today's dates. Its phone numbers belong to nobody.

## Check a change

```
npm run typecheck
npm test                          # needs a local Postgres, see tests/helpers/global.ts
npx next build && npx playwright test
```

## From a change to the live site

1. Work on a branch and open a pull request. **Checks** runs all tests.
2. Merge it into `main`. **Checks** runs again.
3. When it is green, **Hostinger** updates the database, uploads what changed and waits until the new version answers.

Never commit real settings, people or phone numbers: this repository is public. Settings live in Hostinger and in GitHub's secrets.

## Guides

| Guide | About |
| --- | --- |
| [HOSTINGER](docs/HOSTINGER.md) | Going online, updates, and what to do when something is wrong |
| [DEPLOY](docs/DEPLOY.md) | Other hosting, the chat, emails, backups, and the list before the first real gym |
| [GOOGLE](docs/GOOGLE.md) | Google Analytics, Tag Manager and Search Console |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | How it is built, and the rules for changing it |
| [PHONE-APP](docs/PHONE-APP.md) | Installing the phone app, and how it works |
| [DOOR](docs/DOOR.md) | Fingerprint machines: what is proven and what still needs a real one |
| [BILLING](docs/BILLING.md) | How gyms are billed |
| [NAMES](docs/NAMES.md) | Where the old name, GymDost, is still used and why |

## Not finished on purpose

- **Automatic WhatsApp.** Staff send each message with one tap. The place for a provider is `delivery()` in `src/server/services/messages.ts`.
- **Online card payments from gyms.** Owners pay by transfer. The place for a payment company is `src/server/billing/provider.ts`.
- **Address, phone and tax number.** They are empty in `src/lib/company.ts`, so they show nowhere. Fill them in there and they appear on the policies and invoices.
