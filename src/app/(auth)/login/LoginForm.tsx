"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { PasswordInput } from "@/components/PasswordInput";
import { cx, Field, inputCls } from "@/components/ui";
import { afterSignIn } from "@/lib/after-sign-in";
import { api } from "@/lib/api";

const go = (admin: boolean) => { location.href = afterSignIn(new URLSearchParams(location.search).get("next"), admin); };

export function LoginForm() {
  const [mfa, setMfa] = useState(false);
  if (mfa)
    return (
      <AuthForm key="mfa" title="Enter your code" sub="Open your authenticator app and type the 6-digit code for Nafaro." button="Continue"
        onSubmit={async (f) => go((await api.post<{ admin: boolean }>("/api/auth/totp", { code: String(f.get("code")) })).admin)}
        foot="Lost your phone? Use one of your recovery codes.">
        <Field label="Code"><input name="code" className={cx(inputCls, "app:text-[22px] app:tracking-[.12em]")} autoFocus autoComplete="one-time-code" inputMode="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" required /></Field>
      </AuthForm>
    );
  return (
    <AuthForm key="login" title="Sign in" button="Sign in"
      onSubmit={async (f) => {
        const r = await api.post<{ mfa: boolean; admin: boolean }>("/api/auth/login", { identifier: f.get("identifier"), password: f.get("password") });
        if (r.mfa) setMfa(true); else go(r.admin);
      }}
      foot={<>New to Nafaro? <Link href="/#demo" className="font-medium underline">Book a demo</Link></>}>
      <Field label="Phone or email"><input name="identifier" className={inputCls} autoComplete="username" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="0300 1234567" required autoFocus /></Field>
      <Field label="Password"><PasswordInput name="password" autoComplete="current-password" enterKeyHint="go" required /></Field>
      <p className="text-right text-sm app:-mt-3 app:mb-1 app:text-[15px]"><Link href="/forgot" className="text-ink-2 underline app:inline-flex app:min-h-11 app:items-center">Forgot password?</Link></p>
    </AuthForm>
  );
}
