# How Nafaro bills the gyms

Prices are in one file, `src/lib/pricing.ts`. Change them there and the website, the calculators, the terms, new invoices and the tests follow. Invoices already made keep their amount. The rules are in `src/server/services/billing.ts`. The numbers below are today's; the file has the last word.

## From trial to paid

| Day | What happens |
| --- | --- |
| Sign-up | 14 days free, every feature open |
| Trial ends | First invoice, for the month that starts that day |
| 7 days later | Due |
| Next day | "Payment late". A notice shows; everything works |
| 10 days after the due date has passed | "Stopped". See below |
| Every month | A new invoice on the same day of the month. A gym that started on the 31st gets the last day of shorter months |

- **Active members** are counted at the moment the invoice is made: not left, not frozen, not lapsed (more than 30 days late). Members who are late by 30 days or less count.
- **Three flat plans, by size:** Starter up to 150 active members, Standard up to 300, Large up to 1,000. Nothing is charged per member. The plan of each invoice is the smallest one the gym fits in that day, up or down, so nobody picks a plan. The invoice says when it changed.
- **More than 1,000 members:** the team agrees a price by hand. Until then the Large price is billed.
- **The door** is included in Standard and Large. On Starter it adds `starterDoor` to the invoice while a machine is switched on, and the invoice says so. During the trial it is free.
- **Setting up** isn't billed by the app. The visit, the software and the training are free on every plan. When our team visits to connect Nafaro to a fingerprint machine and door lock the gym already has installed, it charges `machineSetup` once, by hand. That price doesn't cover supplying or fitting a new machine or lock.
- Dates are the gym's own calendar dates (`gyms.timezone`).

The billing job runs every hour. Running it twice changes nothing. After missed runs it makes one invoice for each month that began since, each due 7 days after it is really made. One gym's error doesn't stop the others; the job then shows as failed under Admin, Jobs and record.

## Paying

**By transfer, now.** The owner sees Nafaro's account (`BILLING_*` settings), sends the money and enters the transaction ID. An ID is accepted once across all gyms, however it is typed. The invoice is then "Being checked". An admin looks for the money in Nafaro's own account and marks it paid, or sends it back with a reason. While an invoice is being checked it never makes a gym late. After it is sent back the owner has at least 3 days before anything stops.

**Online, later.** `src/server/billing/provider.ts` has one interface, `BillingProvider`. To add a company such as Safepay: write it, return it from `onlineProvider()` when its keys are set, and point its webhook at `/api/billing/webhook/<name>`. The signature is checked, and each message is stored with the company's own ID, so a repeat does nothing. A payment that doesn't fit (wrong amount, already paid, cancelled invoice) is never counted; it waits for an admin under Invoices.

The only provider in the code today is **test money**. It works only when `APP_URL` is `http://localhost` or `http://127.0.0.1`, the app isn't on Vercel, and it is a development server or has the test clock on. A real site has a public https address, so it can't be switched on there by one wrong setting.

## When a plan stops

A stopped or ended gym can read and export everything. It can't add or change records. No invoices are made while it is stopped. Marking the invoice paid opens it at once; if the month on that invoice is over by then, the paid month starts on the day of payment.

### The door: members are never locked out because the owner owes us

Reception can't record fees while the plan is stopped, so members' due dates would pass and the door would shut out people who have paid their gym. So:

1. From the day the plan stops, the door judges everyone **by that day**. Whoever was let in then stays let in, for as long as the plan is stopped. Whoever was already kept out for not paying stays out.
2. When the gym is back, this lasts **7 more days**, so reception can enter what members paid in the meantime. Then the normal rule returns.
3. The same holds when a gym cancels and when Nafaro pauses it.

This is in the database: `gyms.door_hold_from` and `door_hold_until` are set by triggers when a gym stops or comes back, and the `member_state` view, the one definition of door access, uses them. Freezing and "opened by staff" work as always.

We chose no end date for the first rule. An owner who never pays loses control of who gets in, which is reason enough to pay, and no paying member is ever turned away over a bill they know nothing about.

## Cancelling and coming back

Cancelling takes effect at the end of the month already invoiced, but not before `minMonths` (6) months from the gym's first invoice; until then the monthly invoices go on, and Billing says so before the owner confirms. In the trial it takes effect when the trial ends and nothing is owed. A stopped gym that cancels ends with its month and isn't invoiced for the rest. Nothing is deleted. Coming back starts a new month that day, with 7 days to pay. An unpaid older invoice has to be paid first.

## What an admin can do

Under `/admin`, with 2-step login: extend a trial (also after it ended, if nothing was paid; the unpaid invoice is cancelled), mark an invoice paid, send it back or cancel it, pause a gym and open it again (time paused isn't charged), look inside for an hour, and make a password link for an owner without email. Each needs a reason or a confirmation, and is written to `admin_log` and the gym's own record.

- First admin: `npm run make-admin -- <phone or email> --name "Their Name"`. There is no default admin.
- Deleting a gym for good when its owner asks: `npm run delete-gym -- <slug> --confirm <slug>`. It prints Nafaro's own invoices first, to keep for the accounts.
