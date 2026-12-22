"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Field, inputCls } from "@/components/ui";
import { api } from "@/lib/api";

export default function ForgotPage() {
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <div className="space-y-3">
        <h1 className="text-[26px] font-semibold">Check your email</h1>
        <p className="text-ink-2">If this account has an email address, a link to set a new password is on its way. It works for one hour.</p>
        <p className="text-ink-2">Staff without an email: ask your gym&apos;s owner for a new password link. They can make one under Settings.</p>
        <Link href="/login" className="inline-block font-medium underline">Back to sign in</Link>
      </div>
    );
  return (
    <AuthForm title="Forgot your password?" sub="We'll email you a link to set a new one." button="Send the link"
      onSubmit={async (f) => { await api.post("/api/auth/forgot", { identifier: f.get("identifier") }); setSent(true); }}
      foot={<Link href="/login" className="underline">Back to sign in</Link>}>
      <Field label="Phone or email"><input name="identifier" className={inputCls} autoComplete="username" required autoFocus /></Field>
    </AuthForm>
  );
}
