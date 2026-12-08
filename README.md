# GymDost — clickable demo

Fee collection and door access for gyms in Pakistan. This is the **clickable demo** for sales visits and team review: every screen works, but WhatsApp, payments and the fingerprint device are simulated and the data lives in the browser (`localStorage`).

## What's in it

| Route | What it shows |
| --- | --- |
| `/` | Marketing landing page: fee-loop animation, leak calculator, how it works, FAQ, setup-visit form (simulated) |
| `/pricing` | Starter (PKR 2,500 up to 100 members) and Standard (PKR 25 per active member), price calculator |
| `/security` | Plain-language data protection page (English + Urdu lines) |
| `/app` | Owner dashboard: fees collected vs expected, screenshots waiting, renewals needing a nudge, check-ins by hour, evening WhatsApp summary, audit trail |
| `/app/inbox` | Payment inbox: receipt screenshots read, matched to members, flagged (duplicate, short amount, unknown number, old receipt); one-tap confirm renews the member, reopens the door and sends a receipt |
| `/app/renewals` | Overdue / due today / next 7 days, last reminder status, bulk remind |
| `/app/members` | Filters, search, bulk remind, add member, member drawer (pay, remind, freeze, extend, 24 h door override, reverse payment) |
| `/app/payments` | Ledger, cash by staff, reversals (no deletes), audit trail, CSV export |
| `/app/attendance` | Device status, simulate a fingerprint/QR scan, live feed, turned-away list, printable QR |
| `/app/whatsapp` | Three sending modes (click-to-send, shared number, own number via simulated Embedded Signup), templates in English / Roman Urdu / Urdu, schedule, usage and Meta fees, message log |
| `/app/import` | CSV import with column mapping, phone clean-up, duplicate detection and a messy sample sheet |
| `/app/settings` | Gym profile, plans, staff roles and 2-step login, export everything, reset demo |

Use the **Owner / Receptionist** switch in the sidebar to show role differences. **Reset demo data** restores the sample gym. Sample data regenerates each day so dates stay realistic.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # production build
```

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Zustand (persisted to localStorage) · lucide-react · papaparse · qrcode.

## Code map

- `src/lib/seed.ts` — sample gym generator (members, payments, inbox receipts, check-ins, messages, audit)
- `src/lib/store.ts` — all actions (confirm screenshot, record/reverse payment, reminders, freeze/extend, scans, import) and the monthly numbers
- `src/lib/status.ts` — member status and the door-access rule (grace period)
- `src/lib/templates.ts` — WhatsApp templates in three languages and Meta billing category
- `src/components/gym.tsx` — shared product pieces (receipt, reminder and payment modals, member drawer)

## Moving to the real MVP

The demo maps one-to-one onto the approved spec (Next.js + Supabase + an always-on Node service for WhatsApp webhooks and ZKTeco ADMS). Replace `src/lib/store.ts` actions with Supabase queries/RPCs behind Row Level Security, and the simulated parts with:

- WhatsApp: Gupshup Partner API + Meta Embedded Signup (Coexistence) — `sendReminders`, `connectOwnNumber`
- Receipt reading: a vision model with structured output feeding `inbox`
- Door: ADMS endpoints (`/iclock/cdata`, `/iclock/getrequest`) — `simulateCheckin`, `syncDevice`
