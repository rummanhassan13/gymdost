import { Database, Download, Fingerprint, KeyRound, ScrollText, ServerCog } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Section, SiteFooter, SiteHeader } from "@/components/marketing";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = { title: "Your data — GymDost" };

const POINTS = [
  {
    icon: Database,
    title: "Your gym is walled off from every other gym",
    body: "Each gym's records are separated inside the database itself, not only in the app. If our code forgets to check, the database still refuses to show one gym's members to another gym's login.",
    ur: "ہر جم کا ڈیٹا الگ رکھا جاتا ہے۔",
  },
  {
    icon: ServerCog,
    title: "Encrypted between you and us, and on disk",
    body: `Your phone and computer talk to GymDost over an encrypted connection. The company that hosts our database encrypts it on disk.${COMPANY.backupsOn ? " A backup is made every night." : ""}`,
    ur: "آپ کا کنکشن انکرپٹڈ ہوتا ہے۔",
  },
  {
    icon: Fingerprint,
    title: "Fingerprints stay on your machine",
    body: "GymDost stores no fingerprints or faces. We keep a member number, the time of each scan and how they checked in. To say who is allowed in, we send the machine each member's number and name.",
    ur: "انگلیوں کے نشان آپ کی مشین پر ہی رہتے ہیں۔",
  },
  {
    icon: ScrollText,
    title: "Nothing about money can be quietly changed",
    body: "Payments can't be deleted. A mistake is reversed by the owner with a written reason, and changes to money or door access are recorded with the person's name.",
    ur: "ہر ادائیگی کا مکمل ریکارڈ۔",
  },
  {
    icon: KeyRound,
    title: "Each staff member has their own login",
    body: "Owner, manager, receptionist and trainer each see only what their role needs. Anyone can add 2-step login to their account, and owners and managers should.",
    ur: "ہر عملے کا اپنا لاگ اِن۔",
  },
  {
    icon: Download,
    title: "Your data is yours to take",
    body: "Download your members, payments and check-ins any time, in files Excel opens, even after your plan ends. If you leave, we delete your data when you ask.",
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
                <li>Member name, WhatsApp number, plan, dates, notes and visit times</li>
                <li>Payments: amount, method, transaction ID, who recorded it</li>
                <li>Payment screenshots members send, kept with the gym&apos;s records</li>
                <li>The WhatsApp messages prepared for members, and which ones staff opened to send. We can&apos;t see whether WhatsApp delivered them, or any replies</li>
              </ul>
              <p className="mt-3 text-ink-2">We don&apos;t ask for CNIC numbers or card details, and we never sell your members&apos; data.</p>
              <h2 className="mt-8 text-[26px] font-semibold">Where the door connection is weaker</h2>
              <p className="mt-3 text-ink-2">Fingerprint machines like ZKTeco&apos;s can&apos;t use an encrypted connection. The machine talks to our gateway over ordinary internet traffic, which someone on the same network could read. It carries member numbers, names and scan times. We tell the machine not to send fingerprints, faces or photos, and throw them away if it does. From the gateway to GymDost the connection is encrypted. Each machine gets its own key to connect with, unless you turn that off for a model that can&apos;t send one.</p>
            </div>
            <div>
              <h2 className="text-[26px] font-semibold">WhatsApp consent</h2>
              <p className="mt-3 text-ink-2">GymDost only prepares messages for members marked as having agreed. If someone asks your gym to stop, turn messages off in their profile and no more are prepared. The WhatsApp page lists everyone who hasn&apos;t agreed.</p>
              <h2 className="mt-8 text-[26px] font-semibold">When our team looks at your gym</h2>
              <p className="mt-3 text-ink-2">To help you, someone at GymDost can look inside your gym for an hour at a time, after writing down why. They can&apos;t change anything. You see every visit in Settings and can end one yourself.</p>
              <h2 className="mt-8 text-[26px] font-semibold">Privacy policy and terms</h2>
              <p className="mt-3 text-ink-2">Read the <Link href="/privacy" className="font-medium text-ink underline">privacy policy</Link> and the <Link href="/terms" className="font-medium text-ink underline">terms of service</Link>. Both are drafts until a lawyer has reviewed them.</p>
            </div>
          </div>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
