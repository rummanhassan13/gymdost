"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { api, ApiError } from "@/lib/api";
import { displayPhone, normalisePhone } from "@/lib/format";
import { countDemoRequest } from "@/lib/google";
import { GYM_SIZES, readVisit } from "@/lib/leads";

type Problems = Partial<Record<"name" | "phone" | "gym" | "email", string>>;
function check(f: Record<string, string>): Problems {
  const p: Problems = {};
  if (f.name.length < 2) p.name = "Please tell us your name.";
  if (!f.phone) p.phone = "Please add your mobile number, so we can call you.";
  else if (!normalisePhone(f.phone)) p.phone = "This doesn't look like a Pakistani mobile number. Write it like 0300 1234567.";
  if (!f.gym) p.gym = "Please tell us your gym's name.";
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) p.email = "This email address isn't complete. You can also leave it empty.";
  return p;
}

function Box({ label, name, problem, optional, ...rest }: { label: string; name: string; problem?: string; optional?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={`demo-${name}`} className="mb-1.5 block text-[15px] font-medium text-ink">{label}{optional && <span className="font-normal text-ink-3"> (optional)</span>}</label>
      <input {...rest} id={`demo-${name}`} name={name} aria-required={!optional} aria-invalid={!!problem} aria-describedby={problem ? `demo-${name}-problem` : undefined}
        className={`h-12 w-full rounded-[10px] border bg-paper px-3.5 text-[16px] text-ink placeholder:text-ink-3 focus:outline-2 focus:outline-offset-1 focus:outline-iron ${problem ? "border-overdue" : "border-edge"}`} />
      {problem && <p id={`demo-${name}-problem`} className="mt-1.5 text-[14px] text-overdue">{problem}</p>}
    </div>
  );
}

/** "Book a demo" on the homepage. The boxes keep their own text, so autofill works and nothing typed is lost when sending fails. */
export function ContactForm() {
  const [problems, setProblems] = useState<Problems>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ name: string; phone: string; email: string } | null>(null);
  const thanks = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sent) thanks.current?.focus(); }, [sent]);

  if (sent)
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="anim-rise rounded-panel bg-paper p-8 text-center focus:outline-none md:p-12">
        <CheckCircle2 size={38} className="mx-auto text-paid" aria-hidden />
        <p className="mt-4 text-[24px] font-semibold">Thanks, {sent.name.split(/\s+/)[0]}.</p>
        <p className="mx-auto mt-2 max-w-[40ch] text-pretty text-[17px] leading-relaxed text-ink-2">We have your request. Our team will call {displayPhone(normalisePhone(sent.phone)!)}{sent.email ? ` or email ${sent.email}` : ""} to pick a time for your demo.</p>
      </div>
    );

  return (
    <form
      // Without a method, a very early press would put what was typed into the address
      method="post" action="/api/leads" noValidate className="relative grid gap-5 rounded-panel bg-paper p-6 sm:grid-cols-2 md:p-8"
      onChange={(e) => { const n = (e.target as unknown as HTMLInputElement).name as keyof Problems; if (problems[n]) setProblems((p) => ({ ...p, [n]: undefined })); }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const f = Object.fromEntries(["name", "phone", "gym", "email", "city", "members", "website"].map((k) => [k, String(new FormData(form).get(k) ?? "").trim()]));
        const p = check(f), first = (["name", "phone", "gym", "email"] as const).find((k) => p[k]);
        setProblems(p); setError("");
        if (first) return (form.elements.namedItem(first) as HTMLInputElement).focus();
        setBusy(true);
        try { await api.post("/api/leads", { ...f, visit: readVisit() }); countDemoRequest(); setSent({ name: f.name, phone: f.phone, email: f.email }); } catch (x) {
          setError(x instanceof ApiError ? x.message : "Something went wrong. Try again.");
        }
        setBusy(false);
      }}
    >
      <Box label="Your name" name="name" maxLength={120} autoComplete="name" problem={problems.name} />
      <Box label="Mobile number" name="phone" type="tel" maxLength={30} autoComplete="tel" inputMode="tel" placeholder="0300 1234567" problem={problems.phone} />
      <Box label="Gym name" name="gym" maxLength={120} autoComplete="organization" problem={problems.gym} />
      <Box label="City or area" name="city" maxLength={80} autoComplete="address-level2" placeholder="Model Town, Lahore" optional />
      <div className="sm:col-span-2"><Box label="Email" name="email" type="email" maxLength={200} autoComplete="email" inputMode="email" problem={problems.email} optional /></div>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-[15px] font-medium text-ink">How many members? <span className="font-normal text-ink-3">(optional)</span></legend>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {Object.entries(GYM_SIZES).map(([v, t]) => (
            <label key={v} className="relative flex h-12 cursor-pointer items-center justify-center whitespace-nowrap rounded-[10px] border border-edge px-2 text-[15px] font-medium hover:bg-chalk has-checked:border-iron has-checked:bg-iron has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-iron">
              <input type="radio" name="members" value={v} className="absolute inset-0 cursor-pointer opacity-0" />{t}
            </label>
          ))}
        </div>
      </fieldset>
      {/* Only form-filling bots see this one */}
      <div aria-hidden className="absolute left-[-9999px] h-0 overflow-hidden"><label>Leave this empty<input tabIndex={-1} autoComplete="off" name="website" /></label></div>
      <div className="sm:col-span-2">
        {error && <p role="alert" className="mb-3 rounded-[10px] bg-overdue-soft px-4 py-3 text-[15px] text-overdue">{error}</p>}
        <button type="submit" disabled={busy} className="h-14 w-full rounded-[10px] bg-iron text-[17px] font-semibold text-white transition-colors hover:bg-iron-2 disabled:opacity-60">{busy ? "Sending…" : "Book my demo"}</button>
        <p className="mt-3 text-center text-[14px] text-ink-3">We use your details only to answer you. <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link></p>
      </div>
    </form>
  );
}
