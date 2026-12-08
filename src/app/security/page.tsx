import { Database, Download, Fingerprint, KeyRound, ScrollText, ServerCog } from "lucide-react";
import type { Metadata } from "next";
import { Section, SiteFooter, SiteHeader } from "@/components/marketing";

export const metadata: Metadata = { title: "Your data — GymDost" };

const POINTS = [
  {
    icon: Database,
    title: "Your gym is walled off from every other gym",
    body: "Each gym's records are separated inside the database itself, not only in the app. Even if our code had a mistake, one gym's login can't read another gym's members.",
    ur: "ہر جم کا ڈیٹا الگ رکھا جاتا ہے۔",
  },
  {
    icon: ServerCog,
    title: "Encrypted, on certified infrastructure",
    body: "Data is encrypted while stored and while travelling. It runs on infrastructure audited to SOC 2 Type 2 and ISO 27001 standards. That certification belongs to our hosting provider, not to GymDost itself.",
    ur: "ڈیٹا ہر وقت انکرپٹڈ رہتا ہے۔",
  },
  {
    icon: Fingerprint,
    title: "Fingerprints never leave your machine",
    body: "The fingerprint itself stays on the device at your gym. GymDost only receives a member number and the time they scanned.",
    ur: "انگلیوں کے نشان آپ کی مشین سے باہر نہیں جاتے۔",
  },
  {
    icon: ScrollText,
    title: "Nothing about money can be quietly changed",
    body: "Payments can't be deleted. A mistake is reversed by the owner with a written reason, and every change to money or door access is recorded with the person's name.",
    ur: "ہر ادائیگی کا مکمل ریکارڈ۔",
  },
  {
    icon: KeyRound,
    title: "Each staff member has their own login",
    body: "Owner, manager, receptionist and trainer each see only what their role needs. Owners can turn on 2-step login for anyone.",
    ur: "ہر عملے کا اپنا لاگ اِن۔",
  },
  {
    icon: Download,
    title: "Your data is yours to take",
    body: "Download your members and payments to Excel any time. If you leave, we delete your data when you ask, and the WhatsApp number and account stay in your name.",
    ur: "اپنا ڈیٹا جب چاہیں ڈاؤن لوڈ کریں۔",
  },
];

export default function SecurityPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Section className="py-14 md:py-20">
          <h1 className="max-w-[20ch] text-[40px] font-semibold leading-tight md:text-[56px]">Your members trusted you with their numbers. We take that seriously.</h1>
          <p className="mt-4 max-w-[62ch] text-[17px] text-ink-2">Here is what we store, how it&apos;s protected, and what stays in your hands. In plain words, because you&apos;ll need to explain it to your members too.</p>
          <div className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-2">
            {POINTS.map(({ icon: Icon, title, body, ur }) => (
              <div key={title} className="border-t border-line pt-5">
                <Icon size={22} className="text-ink-2" />
                <h2 className="mt-3 text-[21px] font-semibold leading-snug">{title}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{body}</p>
                <p lang="ur" className="urdu mt-2 text-right text-[16px] text-ink-3">
                  {ur}
                </p>
              </div>
            ))}
          </div>
        </Section>

        <Section className="border-t border-line bg-paper py-14">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-[26px] font-semibold">What we store</h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-2">
                <li>Member name, WhatsApp number, plan, dates and visit times</li>
                <li>Payments: amount, method, transaction ID, who recorded it</li>
                <li>Payment screenshots members send, kept for 12 months for disputes</li>
                <li>WhatsApp messages sent by GymDost and their delivery status</li>
              </ul>
              <p className="mt-3 text-ink-2">We don&apos;t store fingerprints, CNIC numbers or card details, and we never sell or share your members&apos; data.</p>
            </div>
            <div>
              <h2 className="text-[26px] font-semibold">WhatsApp consent</h2>
              <p className="mt-3 text-ink-2">Members are only messaged after they agree at sign-up, which WhatsApp also requires. Anyone can reply STOP to stop reminders, and the member list shows who has opted out.</p>
              <h2 id="privacy" className="mt-8 scroll-mt-24 text-[26px] font-semibold">Privacy policy and terms</h2>
              <p id="terms" className="mt-3 scroll-mt-24 text-ink-2">
                Full documents will be published here before launch. Pakistan&apos;s Personal Data Protection Bill has not yet been passed; we follow its draft principles anyway.
              </p>
            </div>
          </div>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
