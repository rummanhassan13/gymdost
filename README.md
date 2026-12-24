# Nafaro

Gym management for gyms in Pakistan: fees and renewals, WhatsApp reminders sent with one tap from the gym's own phone, payment screenshots read and matched, fingerprint door and QR check-in, staff roles, and billing for selling it to many gyms. Every gym's data is separated inside the database.

| Who | Where | What |
| --- | --- | --- |
| Visitors | `/`, `/pricing`, `/security`, `/privacy`, `/terms` | Website and sign-up with a 14-day trial |
| Gym owner and staff | `/app` | Today, inbox, renewals, members, payments, requests, door, WhatsApp, import, billing, settings |
| Members | `/p/…`, `/c/…` | See the fee and send a receipt; check in with the QR code at the entrance |
| You | `/admin` | Gyms, invoices, leads, support visits, health |

## Run it on your computer

You need Node 22 and Postgres 15 or newer.

```
npm install
cp .env.example .env.local        # set DATABASE_URL, APP_SECRET and GATEWAY_SECRET
export $(grep -v '^#' .env.local | xargs)
npm run db:migrate
npm run dev                       # http://localhost:3000, then "Start a free trial"
```

## Check it

```
npm run typecheck
npm test                          # needs a local Postgres, see tests/helpers/global.ts
npx playwright test               # clicks through the app in a real browser
```

## A gym to show people

`npm run demo-gym -- --email demo@example.com` makes a made-up gym with about 140 members and 75 days of fees, visits and reminders, and prints its password. Run it again with `--fresh` before a visit, so the dates end today. Its phone numbers belong to nobody.

## Read next

- [How it is built](docs/ARCHITECTURE.md)
- [Putting it online](docs/DEPLOY.md)
- [Door machines](docs/DOOR.md): what is proven and what still needs a real machine
- [Billing the gyms](docs/BILLING.md)
- [Where the old name is still used](docs/NAMES.md)

## Not finished on purpose

- **Automatic WhatsApp.** Staff send each message with one tap. A provider account comes later; the place for it is `delivery()` in `src/server/services/messages.ts`.
- **Online card payments from gyms.** Owners pay by transfer. The place for a payment company is `src/server/billing/provider.ts`.
