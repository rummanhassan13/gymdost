import { JsonLd } from "@/components/JsonLd";
import { LegalPage } from "@/components/marketing";
import { COMPANY as C, CONTACT, said } from "@/lib/company";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("privacy");
const list = (items: string[]) => <ul className="list-disc space-y-1.5 pl-5">{items.map((i) => <li key={i}>{i}</li>)}</ul>;

export default function PrivacyPage() {
  return (
    <><JsonLd page="privacy" />
    <LegalPage
      title="Privacy policy"
      intro={`This explains what Nafaro keeps about gyms, their staff and their members, why, and what you can ask us to do with it. Nafaro is run by ${said(C.legalName, C.address)}.`}
      sections={[
        { h: "Who decides what", p: [
          "Each gym decides which members it records in Nafaro and why. For member records the gym is in charge, and we keep and process them only to run Nafaro for that gym.",
          "For the accounts of gym owners and staff, for Nafaro's own invoices and for people who fill in the form on our website, we are in charge.",
        ] },
        { h: "What we keep about gym members", p: [
          list([
            "Name, mobile number, gender if the gym enters it, language, and notes the gym writes",
            "Membership plan, fees, due dates, freezes and other changes",
            "Payments: amount, how it was paid, transaction ID and who recorded it",
            "Pictures of payment receipts that members upload or the gym adds, and what was read from them, such as the sender's name",
            "Visits: the time, how they checked in, and whether the door let them in",
            "Fee messages prepared for them and when staff opened them to send",
          ]),
          "We don't keep fingerprints or face data. Those stay on the gym's own machine. We don't ask for CNIC numbers or card details. A receipt picture can show other details, such as an account number, because the member's bank or wallet printed them.",
        ] },
        { h: "What we keep about owners, staff and website visitors", p: [
          list([
            "Owners and staff: name, mobile number, email if given, role, a scrambled form of the password, and 2-step login settings",
            "Sign-ins: time, internet address and type of browser, so people can see and end their own sign-ins",
            "What each person changed in their gym",
            "The gym's Nafaro plan, invoices and transfer IDs",
            "People who ask for a demo on our website: name, number, gym, email, city and number of members if they give them, and which ad, website or page brought them",
            "People who sign up: what they typed on the sign-up page, and which ad, website or page brought them",
            "On which days each person opened their gym's dashboard, so we can see whether Nafaro is being used",
          ]),
          "For owners and staff we use one cookie, to keep you signed in. A member who checks in with the gym's QR code gets one that remembers them on that phone for 180 days, so they don't type their number again. The public pages of our website also have cookies from Google Analytics, explained below. There are no advertising cookies, and nothing from Google runs on the dashboard, the sign-in pages, members' fee pages or the check-in page.",
        ] },
        { h: "What we use it for", p: [
          "To run Nafaro for the gym: memberships, fees, messages, receipts and the door. To keep accounts safe, bill gyms, answer questions and fix problems. We don't sell personal information, and we don't use members' details for advertising.",
        ] },
        { h: "Counting visits to our website", p: [
          "On the public pages of our website we use Google Tag Manager and Google Analytics, to see how many people visit, which pages they open, and which ad or website brought them. Google gets the address of the page, the website you came from, your type of phone or computer and browser, and your internet address, from which it works out roughly where you are. It is also told when somebody has asked for a demo, but not who. What you type in the form or the chat is not sent to it.",
          "We also count visits ourselves: how many times each public page and the sign-up page was opened that day, on a phone or a computer, and from which kind of place, such as Google, Instagram or a typed address. We keep only these totals. They hold no internet address, name or anything else about one person, and this count puts no cookie in your browser. To stop misuse we count requests per internet address in scrambled form, which is cleared away after a day.",
          "To tell one visitor from another, Google Analytics keeps cookies in your browser for up to 2 years. You can delete or block them in your browser's settings, and the website works the same without them. Google may keep this information outside Pakistan, and its own privacy policy applies as well.",
        ] },
        { h: "The chat on our website", p: [
          "Your messages and the answers are used to write the next answer, and we don't save them: they are not in our database or our logs. When AI answers are switched on, what you type and the earlier messages of that chat are sent to Anthropic, the company that makes the AI Claude, which writes the answer. Anthropic says that it doesn't train its AI on messages sent this way unless we agree to it, and that it deletes them within 30 days, or later if the law or a check for misuse needs that. When AI answers are off, our own software picks a written answer and nothing is sent on.",
          "Please don't type names, phone numbers, payment details or anything about your members in the chat. To reach us, use the form on the homepage.",
          "To stop misuse we count messages per internet address. The address is kept only in scrambled form. The count ends after a day and is then cleared away.",
        ] },
        { h: "WhatsApp", p: [
          "Nafaro writes a message and opens WhatsApp on the gym's own phone or computer, where staff send it. From there it is between the gym, the member and WhatsApp, under WhatsApp's own policy. We don't see replies.",
          "Gyms should only message members who agreed. A member who wants the messages to stop can tell the gym, which switches them off in Nafaro.",
        ] },
        { h: "Who else handles it", p: [
          `We use companies to host the app, the database and the files: ${C.hosting}. They act on our instructions.`,
          "If email is switched on, a company that sends email gets the address and the text of messages such as password resets, invoices, sign-ups and requests for a demo.",
          "Receipt pictures are read by software on our own server. If we switch on an AI reader, the picture is also sent to the AI company, Anthropic, to read the amount, date and transaction ID.",
          "If AI answers are switched on in our website's chat, Anthropic gets what visitors type there. The chat has nothing from any gym's records to pass on.",
          "Google counts visits to the public pages of our website, as explained above. It gets nothing from any gym's records.",
          "We give information to authorities only when the law requires it.",
          "Some of these companies keep data outside Pakistan.",
        ] },
        { h: "How it is protected", p: [
          `The database keeps each gym's records apart. Connections to Nafaro are encrypted, passwords are stored scrambled, and each role sees only what it needs. The company that hosts our database encrypts it on disk.${C.backupsOn ? " A backup is made every night." : ""}`,
          "One connection is weaker: fingerprint machines can only talk to our gateway over an unencrypted connection. It carries member numbers, names and scan times.",
          "Our own team can look inside a gym for an hour at a time, after writing a reason, and can't change anything. The owner sees every visit.",
          "No system is perfectly safe. If something goes wrong that affects your information, we'll tell the gyms involved.",
        ] },
        { h: "How long we keep it", p: [
          "Gym and member records stay while the gym uses Nafaro, and after its plan ends, so it can come back or export them. When the owner asks us to delete the gym, we delete its records, receipt pictures and the accounts of people who only worked there.",
          "We keep our own invoices for as long as tax and company law requires.",
          ...(C.backupsOn ? ["Deleted records can stay in backups for a short time, until those are replaced."] : []),
          "Requests from our website form, and sign-ups we haven't opened or have turned down, stay until we delete them. Write to us if you want yours deleted sooner.",
        ] },
        { h: "What you can ask for", p: [
          "If you are a gym member, ask your gym to see, correct or delete what it has about you. If it doesn't answer, write to us and we'll pass it on.",
          `Owners can download the gym's records at any time under Settings. Owners, staff and people who used our website form can write to us at ${C.email} to see, correct or delete their information.`,
        ] },
        { h: "Children", p: ["Some gyms have members under 18. The gym is responsible for having a parent's or guardian's agreement."] },
        { h: "Changes and contact", p: [
          "If we change this policy in a way that matters, we'll tell gym owners before it takes effect.",
          CONTACT,
        ] },
      ]}
    /></>
  );
}
