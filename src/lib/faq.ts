import { PRODUCT } from "./product";

/** The questions on the homepage. The website's chat knows the same answers. Plain facts only: no prices here, they live in pricing.ts. */
export const FAQ = [
  { q: "Do my members need to install an app?", a: "No. They open a link to see their fee and upload a receipt. Only you and your staff log in to Nafaro, from a phone or computer." },
  { q: "What does the AI do today?", a: "It reads payment receipts: the amount, the date and the transaction ID. Nafaro then finds the member and flags a receipt that was used before or is short. You always confirm the money yourself." },
  { q: "Can I connect my own AI agents to Nafaro?", a: "Not yet. Nafaro is built ready for it: your records are in one clean place, every login has its own limits, and every change is recorded with a name. Agents that work inside the dashboard are what we are building next." },
  { q: "Does Nafaro collect the fees?", a: "No. Members pay into your own Raast ID, wallet or bank account. We only read the receipt they send, so you get your money the same way and at the same time as today." },
  { q: "Will my fingerprint machine work?", a: "It needs a cloud setting, often called ADMS or cloud server, which many ZKTeco machines have. Tell us the model and we'll check it with you before you rely on it. Otherwise you can use QR check-in." },
  { q: "What if the internet goes down at the gym?", a: "The machine keeps its own list of who's allowed in, so the door keeps working. Scans upload, and changes reach the door, when the connection comes back." },
  PRODUCT.autoMessages
    ? { q: "Do the reminders go out by themselves?", a: "Yes. Nafaro writes each message and sends it on WhatsApp on the days you choose, from your gym's number." }
    : { q: "Do the reminders go out by themselves?", a: "Not today. Nafaro writes each message and opens WhatsApp with it filled in, and your staff press send. It comes from your gym's own number, and there is no charge per message from us." },
  { q: "What happens to the door if I stop paying Nafaro?", a: "Members who were paid up on that day stay let in. We never lock your members out because of a bill between you and us." },
];
