import "server-only";
import { COMPANY } from "@/lib/company";
import { PRICE_TEXT, PRICING } from "@/lib/pricing";
import { PRODUCT } from "@/lib/product";
import { SOCIAL } from "@/lib/social";

/**
 * What the chat's AI knows about running a gym with Nafaro, on top of the short list in facts.ts. Written from the code of
 * each screen: change a rule there and change its line here. Everything has to be true today, or say "not today" or "planned".
 * Amounts of money come from pricing.ts only, and other big numbers stay out: check.ts throws away an answer with a number it doesn't know.
 */
const auto = PRODUCT.autoMessages;

const SCREENS = `THE PRODUCT, SCREEN BY SCREEN

Today (owner, manager, receptionist)
- The first screen after signing in. It shows payment screenshots waiting to be checked, active members, renewals this week, overdue members, members coming less often, open requests from staff, check-ins by hour compared with a usual day, and a list called "Needs a nudge": everybody due today or late, with one button to remind them.
- Only the owner and manager also see money: fees collected this month, what is expected, what is still to collect and from how many members, tonight's summary, and the latest changes with names. The receptionist sees how many payments came in, not the total.
- A new gym sees a "Getting started" list that ticks itself: Raast ID, plans and prices, members, the door, the QR code.

Members (owner, manager, receptionist; a trainer sees only their own clients)
- For each member: name, mobile number, gender if wanted, plan, own price if there is one, start date, next due date, trainer, message language, notes, visits in the last 30 days and last visit, payments, messages and changes. There are no member photos today.
- Search by name, phone or member number. Lists for due this week, overdue, coming less, frozen, lapsed and left. Every member gets a number, which is also their user ID on the fingerprint machine.
- Adding a member takes a name and a plan. A mobile number is needed only for messages; it has to be a Pakistani mobile. The same name with the same number is refused as a duplicate, but a family may share one number.
- The receptionist can add members and change their details. Only the owner or manager can set a special price, put someone on a free plan, add someone as already paid, mark a member as left or bring them back.
- A member who leaves is marked as left, not deleted: history stays, the door closes, reminders stop.
- Every member keeps their own fee day. Somebody who joined on the 31st stays on the 31st, or the last day of a shorter month.
- Status: active, due soon (within 7 days), due today, overdue, lapsed (more than 30 days late), frozen, left.

Plans and prices
- As many plans as the gym wants, each with a name, a fee and a length: 1, 2, 3, 6 or 12 months. One member is on one plan at a time.
- A new price for a plan counts from each member's next fee. Payments already made, and members with a special price, don't change. A plan can be retired so that nobody new joins on it.

Payments (owner, manager, receptionist)
- Ways to pay: cash, Raast, mobile wallet, bank transfer, card. Raast, wallet and bank transfers need the transaction ID. Nafaro only writes the payment down: it doesn't charge cards or move money.
- Every payment gets a receipt number, the time and the name of the person who recorded it. The receipt can be printed, and a WhatsApp receipt is written for the member.
- Part payment: if a member pays less than the fee, it is kept as a part payment, Nafaro shows what is left, and the due date moves only when the rest is in. Owner or manager can also accept the smaller amount as the full fee, with a reason. The receptionist can ask for that.
- Paying ahead: money for several months moves the date by that many months, and anything over is kept for the next fee.
- A member who pays a few days late keeps their old fee day. After more than 30 days late the membership has lapsed: the next payment starts it again from the day they pay, and the missed months are not added up.
- Nobody can edit or delete a payment, not even the owner. A mistake is reversed by the owner only, with a written reason; it stays in the list, crossed out, and the due date goes back.
- The owner and manager see totals for the month or day by method, and "Cash taken at the desk": cash per day and per person, to match with the drawer at closing. The receptionist can look up payments but sees no totals.
- If the same member already paid today, Nafaro warns before a second payment. If the internet drops while saving, pressing the button again doesn't record it twice.

Payment inbox (owner, manager, receptionist)
- Each reminder holds the member's own link. It opens a page with their first name, the fee, the due date, the gym's Raast ID and account title, and a button to upload a screenshot. No app, no password.
- A screenshot that a member sent on WhatsApp can be added by staff: choose it, drop it or paste it. Pictures as JPG, PNG or WebP. No PDF files.
- Nafaro reads the amount, date, transaction ID and sender's name from receipts of JazzCash, Easypaisa, Raast, SadaPay, NayaPay and bank apps, finds the member, and warns when: the transaction ID was already used, the ID looks almost the same as a used one, the same picture came before, the payment failed or is pending, it went to another account, the amount is short or more, the receipt is more than 3 days old, or the sender's name is different.
- A transaction ID that already paid a fee can't be confirmed a second time. Other warnings ask for a second look and a person decides. Reading can go wrong, and staff can correct every field.
- What it can't do: look into the gym's bank account or wallet. A picture that was cleverly edited can pass. So look in the bank app that the money came, then confirm.
- Rejecting asks for a reason, which the member sees on their fee page in their language.

Renewals (owner, manager, receptionist)
- Three lists: overdue, due today, next 7 days, each with the money still open, the last reminder, and buttons to remind one member or all of them, or to record a payment.

WhatsApp (owner, manager, receptionist)
- ${auto ? "Nafaro writes the messages and sends them by itself on the days the owner chose." : `Nafaro writes the messages and puts them on a "To send" list. Staff tap Send, WhatsApp opens on that phone or computer with the member's chat and the text ready, and they press send there. One tap for each member; it can't go out to everybody with one press. Nafaro can't see whether send was pressed, or any reply.`}
- Five kinds of message: fee due soon, due today, overdue, payment received, part payment received. Each in English, Roman Urdu or Urdu, by the member's own language. The owner can change the wording.
- The owner sets the schedule: the first reminder up to 7 days before the fee, one on the day, a follow-up up to 7 days after, and the time of day. Whoever has paid, is frozen or has left drops off the list by itself. Lapsed members get no scheduled reminder, but staff can still remind them.
- Only members who agreed get messages, and the page lists who hasn't agreed. There are no free-text announcements, offers or birthday messages to all members today.

Requests
- When the receptionist wants to freeze or extend a membership, let someone in for 24 hours, or accept less than the fee, it goes to the owner or manager as a request with a reason. They approve or refuse from their own phone, and approving does the thing at once. There is no alert or push message for it: requests show on Today and in the menu.
- Freeze: 1 to 180 days from today. The door pauses, reminders stop, and the due date moves by the same number of days. Ended early, the unused days go back. Extend: 1 to 90 days, with a reason.
- Freezing and extending is done member by member. There is no button for all members at once.

Door and check-ins
- Shows who came in, by the minute, who was turned away and why, unknown scans and the busiest hour. A trainer sees only their clients, without the reason.
- Three ways in: a fingerprint or face machine, the QR code at the entrance, or a check-in by staff at the desk.
- QR code: the gym prints it. The member scans it with the phone's camera; the first time they type their mobile number and member number, then the phone is remembered. They get a green or red screen with a moving clock to show at the desk. It doesn't open a door. Somebody who photographed the code could check in from home; the owner can make a new code.
- Machine: a member who is late past the grace period (0 to 30 days, set by the owner), lapsed, frozen or marked as left is stopped on the machine, and their fingerprint stays on it so they needn't enrol again. After the payment is confirmed they are let in again when the machine next asks Nafaro, normally within minutes. Some machines only support deleting the person, and then they enrol again.
- New members get their number in Nafaro first, and then enrol the finger on the machine under that number.
- The door knows only whether somebody may come in, not at what time of day. Nafaro sets no hours or slots.
- Letting someone in for 24 hours: owner or manager, saved with their name. The fee stays due.

Import (owner, manager)
- A CSV file with one member on each row. Only the name is needed. Useful columns: mobile, plan, fee, joining date, next due date, old balance, gender, notes, and the number on the fingerprint machine if they are already enrolled. The columns can have any name, in English or Urdu; Nafaro guesses which is which and the person corrects it.
- Every row is shown before anything is saved. Phone numbers, dates and amounts are tidied; duplicates and mistakes are marked to fix or leave out. Plans in the sheet are matched with the gym's plans or created.
- Members who are already on the machine keep their number and fingerprint. The last import can be undone within 24 hours, as long as none of those members has paid or visited.
- What comes across is the member list with due dates and old balances. Old payments and old attendance don't.

Evening summary (owner)
- Written each evening at the time the owner sets: money collected by method, reversals, screenshots waiting, check-ins, people turned away, and how many fees are due tomorrow. It waits in Nafaro, and the owner can send it to their own WhatsApp with a tap. ${auto ? "" : "It doesn't arrive by itself today."}

Settings, billing and logins
- Settings: gym name and area, Raast ID and account title, grace days, summary, plans, staff, visits by Nafaro's team, downloads. Only the owner changes them, apart from plans, which the manager can change too.
- Staff are invited with a link that the owner sends them. They choose their own password. Signing in is by mobile number or email.
- Anyone can add 2-step login: a code from an authenticator app such as Google Authenticator, with recovery codes for a lost phone. A person sees the devices they are signed in on and can sign the others out.
- Billing (owner): plan, price, invoices, paying and cancelling.
- Downloads (owner, manager): members, payments, check-ins and the record of who did what, as files that Excel opens.

WHO CAN DO WHAT
- Owner: everything. Only the owner reverses payments, manages staff, sets the Raast ID, the wording and the schedule, and sees Nafaro's bill. A gym can have more than one owner.
- Manager: members, plans, payments, totals, downloads, import, the machine, and answers requests. Can't reverse a payment, manage staff or change where fees are paid.
- Receptionist: adds members, records payments, checks screenshots, sends messages, checks people in, and asks for the rest. No totals, no downloads, no reversing, no special prices.
- Trainer: only the clients assigned to them: name, plan, visits, notes. No phone numbers and no fees.
- These limits are in the database too, not only in the buttons.

GETTING STARTED
- Before: book a demo on this website. The team gets back by phone or email, shows Nafaro, and starts the ${PRICING.trialDays} free days if the gym wants it. The dashboard opens, and the free days count, from the moment the team activates the gym's account. Have the member list ready by then, because the free days are short.
- Free day 1: add the Raast ID and account title, the plans and fees, and the grace days. Import the member list or add members by hand. Ask members if they agree to messages on WhatsApp.
- Free day 2: give each staff member their own login. Print the QR code. Record every new payment in Nafaro, cash too.
- Free day 3: send the reminders that are ready in the morning, confirm the first screenshots, and look at the cash per person at closing and the evening summary. Then decide. Nothing is charged by itself, because there is no card.
- After that: if there is a fingerprint machine, let the team check the model, then get it connected and test it with one or two people before relying on it. Keep the old register next to it until the numbers match.
- How long it takes depends on the state of the member list. A clean sheet goes in in one sitting; a paper register has to be typed first, by the gym or by our team on the free setup visit.`;

const PROBLEMS = `PROBLEMS GYM OWNERS HAVE, AND WHAT NAFARO DOES AND DOESN'T DO

- Fees come late or are forgotten: every morning there is a list of who is due and who is late, with a message ready for each. With a connected machine, late members are stopped after the grace period. It can't make anybody pay, and ${auto ? "a member can still ignore a message" : "staff still have to press send"}.
- Asking for money feels awkward: the message is polite, comes from the gym and goes to everybody on the same day, so nobody is singled out. It has the amount, the date and how to pay. The owner can change the words.
- "The member says they paid": search their name, receipt number or transaction ID. Every payment has a date, method and the person who took it. If nothing is there, ask for the receipt.
- The register is lost, torn or unclear: records are kept online, so they aren't in one book or one computer. The owner can download a copy at any time.
- Cash doesn't add up, or staff may be taking money: each cash payment has a receipt number and a name, nobody can delete it, and the owner sees the cash per person per day to match with the drawer. If somebody takes cash and writes nothing, Nafaro can't see it directly; but the member stays unpaid, gets reminders and is stopped at the door, so it comes out quickly. Tell members to always ask for a receipt.
- Old or edited payment screenshots: a used transaction ID is refused, and the same picture, a short amount, an old date or another account is flagged. An edited picture with a new ID can still pass, so check the bank app before confirming.
- Friends and relatives let in free: only the owner or manager can open the door for someone for 24 hours, and it's saved with their name. Free memberships and special prices are also theirs only. Nafaro can't see a person who walks in behind someone or past the desk without checking in.
- Members sharing a card or a number: with a fingerprint or face machine that isn't possible in the same way. With the QR code it is, if somebody gives away their phone, so the desk should look at the name on the screen.
- Members who quietly stop coming: "Coming less" lists members who pay but came 3 times or less in 30 days. It needs check-ins by machine, QR or desk, and works on the Today screen after 30 days of them. The gym calls them; Nafaro has no ready message for this today.
- Members who left and owe money: they show as overdue, then lapsed after 30 days. Staff can remind them, or mark them as left. Nafaro doesn't chase debts.
- Freeze requests, travel, illness, exams: freeze by days, and the fee moves on by the same days. Staff ask, the owner decides.
- Ramzan, Eid or a closed gym: freeze or extend members one by one. For a whole gym at once there is no button today. The gym can also raise the grace days for a while.
- Raising the fee: change the plan's price; each member pays it from their next fee. Members with an agreed special price stay on it until the owner or manager changes it.
- Many packages, like gym only, gym with cardio, student, couple, 3 months: make a plan for each. Day passes and visit packs are not there today; the shortest plan is a month.
- Couples and families: each person is their own member, and they may share one mobile number. There is no family account or family fee; give each a special price or their own plan. One transfer can pay for one member only, because a transaction ID is accepted once, so ask for a transfer for each person.
- Admission or registration fee: there is no separate field for it today. The owner or manager can set a special price for the first fee and take it off afterwards.
- Fine for late payment: not added by itself today. The owner or manager can set a special price for that one fee and take it off afterwards.
- Getting new members: Nafaro does no marketing, no ads and no leads. It helps to keep the members the gym has, with the "Coming less", overdue and left lists.
- Part payments and udhaar: kept with the member, with the rest shown. The due date moves when the fee is complete.
- Personal trainers: assign members to a trainer, who sees their visits. A plan can include personal training in its fee. A second fee next to the gym fee, trainer commission and salaries are not there today.
- Ladies' timing or a ladies' section: make a plan for ladies and keep the gender on the member. Nafaro can't limit the door by hour and has no time slots, so the staff look after the timing. A trainer sees no phone numbers; the desk does.
- Load-shedding and internet cuts: what was saved isn't lost, because the records aren't on the gym's computer. During a cut, use Nafaro on a phone with mobile data. Without any internet the screens don't open, so write the payment down and enter it later. The fingerprint machine keeps its own list without internet, but it needs electricity: put it and the router on a UPS.
- Staff who don't like computers: it works on an ordinary phone, and the daily work is three things: record a payment, send the ready messages, confirm a screenshot. The screens are in English only. The team shows the front desk how it works on the free setup visit.
- The owner isn't at the gym: sign in from any phone or computer and see money, check-ins and requests as they are now; answer requests from there; read the evening summary. There are no push alerts today.
- The receptionist leaves: switch off their login in Settings and it stops at once. What they recorded stays, with their name. Invite the new person with their own link. That's why nobody should share a login.
- Coming from another gym app or Excel: export the member list there and import it as CSV. Members already on the fingerprint machine can keep their numbers. Old payment history stays in the old app, so keep a copy.
- Is it worth it for a small gym: Starter is made for up to ${PRICING.starter.maxMembers} active members. A gym with a few dozen members who all pay on time may be fine with a register. It helps when fees are forgotten, when staff take cash, or when the owner isn't there every day. The free days show it with their own members.
- Several branches: each branch is its own gym in Nafaro, with its own members, staff, prices and bill. One login can be added to more than one gym and switch between them in the menu. There is no combined report, and a member of one branch isn't known in the other. The team helps set up a second one; whether there is a better price for several is for the team to say.
- Tax and accounts: receipts and the payments file are there for the accountant. Nafaro makes no tax invoices, files nothing with the FBR and keeps no expenses, rent, salaries or profit.
- Members' privacy: no CNIC, no card details, no fingerprints. Only owner, manager and receptionist see phone numbers, and only owner and manager can download the list. Records are never sold.
- "My members pay cash": that works. Record the cash, print or send the receipt, and the date moves. Raast is only needed if members pay online.
- "I have no fingerprint machine": not needed. Use the QR code or check people in at the desk. A machine can be added later on any plan.
- "Why not just WhatsApp and Excel": that works for some gyms, and it's free. What it doesn't do is move due dates by itself, notice a screenshot that was used before, show who took which cash, stop a late member at the door, or keep staff from changing old entries.
- Members don't want another app: they don't need one, only a link.
- Not there today: selling supplements or a stock list, expenses, salaries, staff attendance, class booking, lockers, workout or diet plans, a members' app, online card payments, member photos, sign-up by members themselves.`;

const BUYING = `BUYING NAFARO

- How to start: press "Book a demo" on this website and fill in the short form. The team gets back by phone or email. There is no button to sign up alone; the team starts the free days.
- The demo: the team shows the dashboard, answers questions about the visitor's own gym, and sets up the ${PRICING.trialDays} free days if they like it. Useful to have ready: how many active members, which plans, how fees are paid, and the machine's model if there is one. The day and time are agreed with the team; don't promise any.
- After the free days: an invoice comes. Nothing is taken automatically. If the gym doesn't want to go on, it cancels under Billing before the free days end and owes nothing.
- Contract: none beyond the month. It is paid month by month and can be stopped in any month under Billing. A month already invoiced still has to be paid, and part of a month isn't paid back.
- Which plan: it follows the gym's size. Starter is ${PRICE_TEXT.starter}, Standard is ${PRICE_TEXT.standard}, Large is ${PRICE_TEXT.large}. ${PRICE_TEXT.door}.
- Setting up: the visit, the software and the training are free on every plan. Only a visit to connect Nafaro to a fingerprint machine and door lock the gym already has installed costs extra, ${PRICE_TEXT.machine}.
- Leaving: download the records before or after. They are kept in case the gym comes back, until it asks for them to be deleted.
- If the bill isn't paid: first a notice, later the gym can only look and download. Members who were paid up on that day stay let in by the door.
- Phones and computers: any recent phone, tablet or computer with a browser. Nothing to install, no server at the gym.
- Several people can work at the same time, each with their own login. Number of staff logins: no limit, no extra price.
- Who is behind it: ${COMPANY.brand}, an ${COMPANY.role} in Lahore. The website links the name at the bottom of the page. Say "Rumman Hassan", never "he" or "she", and don't call it a company. Nafaro is new. Don't name customers or say how many gyms use it: the team can answer that.
- Following Nafaro: it is on ${SOCIAL.map((s) => s.name).join(", ")}. The links are at the bottom of the website.
- AI today and next: today AI reads receipts and answers in this chat. Next, with no date: agents inside the dashboard that look things up and write for the owner, who still decides.
- Compared with other gym software: say what Nafaro does and suggest that they try both with their own members. Good things to compare: fees in rupees and Raast, reminders in Urdu and Roman Urdu, checking of payment screenshots, the machine they already have, the price for their size, and getting their data out. Say nothing bad about any other product and don't guess what it can do.
- If somebody isn't sure: don't push. Suggest the demo or the film.`;

export const KNOWLEDGE = `${SCREENS}\n\n${PROBLEMS}\n\n${BUYING}`;
