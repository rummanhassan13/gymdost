"use client";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { CountVisit } from "@/components/CountVisit";
import { PasswordInput } from "@/components/PasswordInput";
import { Field, inputCls } from "@/components/ui";
import { api } from "@/lib/api";
import { readVisit } from "@/lib/leads";
import { PRICING } from "@/lib/pricing";

export default function SignupPage() {
  return (
    <>
    <CountVisit />
    <AuthForm title="Start your free trial" sub={`${PRICING.trialDays} days with every feature. No card needed. We check each new gym first, and your free days start when we open your account.`} button="Create my gym"
      onSubmit={async (f) => {
        const v = Object.fromEntries(["name", "gymName", "area", "city", "phone", "email", "password"].map((k) => [k, String(f.get(k) ?? "")]));
        await api.post("/api/auth/signup", { ...v, visit: readVisit(), acceptTerms: f.get("terms") === "on" });
        location.href = "/waiting";
      }}
      foot={<>Already have an account? <Link href="/login" className="font-medium underline">Sign in</Link></>}>
      <Field label="Your name"><input name="name" className={inputCls} autoComplete="name" autoCapitalize="words" enterKeyHint="next" required minLength={2} /></Field>
      <Field label="Gym name"><input name="gymName" className={inputCls} autoComplete="organization" autoCapitalize="words" enterKeyHint="next" required minLength={2} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Area"><input name="area" className={inputCls} autoCapitalize="words" enterKeyHint="next" placeholder="Johar Town" /></Field>
        <Field label="City"><input name="city" className={inputCls} autoCapitalize="words" enterKeyHint="next" placeholder="Lahore" /></Field>
      </div>
      <Field label="Mobile number" hint="You sign in with this."><input name="phone" className={inputCls} inputMode="tel" autoComplete="tel" enterKeyHint="next" placeholder="0300 1234567" required /></Field>
      <Field label="Email (optional)" hint="Lets you reset a forgotten password yourself."><input name="email" type="email" className={inputCls} autoComplete="email" enterKeyHint="next" /></Field>
      <Field label="Password" hint="At least 8 characters."><PasswordInput name="password" autoComplete="new-password" required minLength={8} /></Field>
      <label className="flex items-start gap-2.5 text-sm text-ink-2 app:min-h-11 app:gap-3 app:text-[15px]">
        <input type="checkbox" name="terms" required className="mt-1 size-4 accent-iron app:mt-0 app:size-6 app:shrink-0 app:accent-marigold" />
        <span>I agree to the <Link href="/terms" target="_blank" className="underline">terms</Link> and <Link href="/privacy" target="_blank" className="underline">privacy policy</Link>.</span>
      </label>
    </AuthForm>
    </>
  );
}
