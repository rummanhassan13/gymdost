import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { LegalPage } from "@/components/marketing";
import { COMPANY as C } from "@/lib/company";
import { PRICE_TEXT, PRICING } from "@/lib/pricing";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("terms");

export default function TermsPage() {
  return (
    <><JsonLd page="terms" />
    <LegalPage
      title="Terms of service"
      intro={`These are the terms between ${C.legalName} ("we") and the gym that signs up for Nafaro ("you"). The person who signs up confirms they may agree to this for the gym.`}
      sections={[
        { h: "What Nafaro does", p: [
          "Nafaro keeps your members, fees and check-ins, prepares WhatsApp messages for your staff to send, reads payment receipts, and can switch members on and off on a fingerprint machine that supports it.",
          "Nafaro never holds your members' money. They pay you directly.",
        ] },
        { h: "Free trial", p: [`The first ${PRICING.trialDays} days are free, with every feature. You don't give card details. If you cancel before the trial ends you pay nothing.`] },
        { h: "Price and invoices", p: [
          <ul key="p" className="list-disc space-y-1.5 pl-5"><li>Starter: {PRICE_TEXT.starter}.</li><li>Standard: {PRICE_TEXT.standard}.</li><li>Large: {PRICE_TEXT.large}.</li></ul>,
          `${PRICE_TEXT.door}. With more than ${PRICING.large.maxMembers.toLocaleString("en-PK")} active members we agree a price with you; until then the Large price applies.`,
          "An active member is anyone who hasn't left, isn't frozen and isn't more than 30 days late with their fee, counted on the day the invoice is made.",
          `You get an invoice for the month ahead when the trial ends, and then once a month. It is due ${PRICING.payWithinDays} days later. Your plan for the month is the one that fits your active members that day.`,
          `A visit to set up Nafaro and show your staff how it works is free on every plan. If you ask us to connect Nafaro to a fingerprint machine and door lock already installed at your gym, that visit and the connecting cost ${PRICE_TEXT.machine}. Nafaro works only with machines that have a cloud (ADMS) setting, so we check the model with you first. [Taxes: say whether prices include them.]`,
          "We'll tell you at least 30 days before a price goes up. [Confirm the notice period.]",
        ] },
        { h: "If an invoice isn't paid", p: [
          `If it is still unpaid ${PRICING.suspendAfterDays} days after the due date, your plan stops. You and your staff can still see and export everything, but not add or change records. We make no new invoices while it is stopped, and everything works again once we've confirmed your payment.`,
          "We don't lock your members out because of a bill between you and us. Members who were paid up on the day your plan stopped stay let in by a door that Nafaro controls.",
        ] },
        { h: "Cancelling", p: [
          `After the free trial you stay for at least ${PRICING.minMonths} months, counted from your first invoice. You can cancel under Billing at any time: in those first months it takes effect when they are over, and after that at the end of the month you've been invoiced for. Invoices up to that day still have to be paid. We don't refund part of a month. [Confirm with a lawyer.]`,
          "Your records are kept so you can come back or export them. Ask us to delete them whenever you like.",
        ] },
        { h: "Your side", p: [
          <ul key="y" className="list-disc space-y-1.5 pl-5">
            <li>Only enter people who are, or are about to be, members of your gym, and tell them that you use Nafaro.</li>
            <li>Only send WhatsApp messages to members who agreed, and follow WhatsApp&apos;s own rules.</li>
            <li>Check that money has really arrived before you confirm a payment. A receipt picture can be faked, and Nafaro can misread one.</li>
            <li>Give each person their own login, keep passwords private, and switch off people who leave.</li>
            <li>Don&apos;t use Nafaro for anything illegal, try to get at another gym&apos;s records, or resell it without our agreement.</li>
          </ul>,
        ] },
        { h: "The door", p: [
          "A fingerprint machine is your equipment. Whether it works with Nafaro depends on its model and settings, so try it before you rely on it. Changes reach it only while it has internet.",
          "Nafaro is not a safety or security system. Keep a way for staff to open the door by hand, and make sure people can always get out.",
        ] },
        { h: "Your data", p: [
          <>The records you put in are yours. We use them only to run Nafaro for you, as the <Link href="/privacy" className="font-medium text-ink underline">privacy policy</Link> explains. You can export them at any time, also after your plan ends.</>,
        ] },
        { h: "If something goes wrong", p: [
          "We work to keep Nafaro running and correct, but we can't promise it will never stop or make a mistake. Keep your own copy of important records by exporting them now and then.",
          "[Lawyer to write: limits on what each side can claim from the other, and what the law doesn't allow us to limit.]",
        ] },
        { h: "Ending or pausing by us", p: ["We may pause a gym that breaks these terms or puts others at risk. We'll give the reason, and you can still see and export your records. If we ever close Nafaro, we'll tell you at least [number of days] before, so you can take your data with you."] },
        { h: "Changes and law", p: [
          "If we change these terms in a way that matters, we'll tell the gym's owner before it takes effect. If you don't agree, you can cancel.",
          `These terms follow the laws of Pakistan, and disputes go to the courts in ${C.courts}. [Lawyer to confirm.]`,
          `Contact: ${C.legalName}, ${C.address}. Email ${C.email}, phone ${C.phone}.`,
        ] },
      ]}
    /></>
  );
}
