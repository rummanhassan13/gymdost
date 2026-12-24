"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Field, inputCls } from "@/components/ui";
import { api } from "@/lib/api";

function go(admin: boolean) {
  const next = new URLSearchParams(location.search).get("next");
  // Only paths inside this app, so a link can't send someone to another site after signing in
  location.href = next && /^\/(app|admin)(\/[\w/-]*)?$/.test(next) ? next : admin ? "/admin" : "/app";
}

export default function LoginPage() {
  const [mfa, setMfa] = useState(false);
  if (mfa)
    return (
      <AuthForm key="mfa" title="Enter your code" sub="Open your authenticator app and type the 6-digit code for this account." button="Continue"
        onSubmit={async (f) => go((await api.post<{ admin: boolean }>("/api/auth/totp", { code: String(f.get("code")) })).admin)}
        foot="Lost your phone? Use one of your recovery codes.">
        <Field label="Code"><input name="code" className={inputCls} autoFocus autoComplete="one-time-code" inputMode="text" required /></Field>
      </AuthForm>
    );
  return (
    <AuthForm key="login" title="Sign in" button="Sign in"
      onSubmit={async (f) => {
        const r = await api.post<{ mfa: boolean; admin: boolean }>("/api/auth/login", { identifier: f.get("identifier"), password: f.get("password") });
        if (r.mfa) setMfa(true); else go(r.admin);
      }}
      foot={<>New to Nafaro? <Link href="/signup" className="font-medium underline">Start a free trial</Link></>}>
      <Field label="Phone or email"><input name="identifier" className={inputCls} autoComplete="username" placeholder="0300 1234567" required autoFocus /></Field>
      <Field label="Password"><input name="password" type="password" className={inputCls} autoComplete="current-password" required /></Field>
      <p className="text-right text-sm"><Link href="/forgot" className="text-ink-2 underline">Forgot password?</Link></p>
    </AuthForm>
  );
}
