"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthForm, AuthTitle } from "@/components/AuthForm";
import { Field, inputCls } from "@/components/ui";
import { api } from "@/lib/api";

export default function ForgotPage() {
  const [sent, setSent] = useState<{ email: boolean } | null>(null);
  if (sent)
    return (
      <div className="space-y-3">
        <AuthTitle className="font-semibold">{sent.email ? "Check your email" : "Ask for a new link"}</AuthTitle>
        <p className="text-ink-2">{sent.email ? "If this account has an email address, a link to set a new password is on its way. It works for one hour." : "We can't send emails right now, so nothing was sent."}</p>
        <p className="text-ink-2">Staff{sent.email && " without an email"}: ask your gym&apos;s owner for a new password link. They can make one under Settings.</p>
        <p className="text-ink-2">Owners{sent.email && " without an email"}: contact Nafaro and we&apos;ll make you a link.</p>
        <Link href="/login" className="inline-block font-medium underline app:inline-flex app:min-h-11 app:items-center">Back to sign in</Link>
      </div>
    );
  return (
    <AuthForm title="Forgot your password?" sub="We'll email you a link to set a new one." button="Send the link"
      onSubmit={async (f) => setSent(await api.post<{ email: boolean }>("/api/auth/forgot", { identifier: f.get("identifier") }))}
      foot={<Link href="/login" className="underline">Back to sign in</Link>}>
      <Field label="Phone or email"><input name="identifier" className={inputCls} autoComplete="username" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send" required autoFocus /></Field>
    </AuthForm>
  );
}
