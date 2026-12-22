"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { Field, inputCls } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { ROLE_LABEL, type Role } from "@/lib/types";

export default function LinkPage() {
  const { token } = useParams<{ token: string }>();
  const { data: t, error } = useApi<{ kind: "invite" | "reset"; name: string; hasPassword: boolean; gym: string | null; role: Role | null }>(`/api/auth/link?token=${encodeURIComponent(token)}`, { revalidateOnFocus: false, shouldRetryOnError: false });
  if (error) return <div className="space-y-3"><h1 className="text-[26px] font-semibold">This link doesn&apos;t work</h1><p className="text-ink-2">{error.message}</p><Link href="/login" className="font-medium underline">Go to sign in</Link></div>;
  if (!t) return <div className="h-40 animate-pulse rounded-xl bg-chalk" aria-label="Loading" />;
  const joining = t.kind === "invite" && t.hasPassword;
  return (
    <AuthForm
      title={t.kind === "invite" ? `Join ${t.gym}` : "Set a new password"}
      sub={t.kind === "invite" ? <>Assalam o Alaikum {t.name}. You&apos;ll be a {ROLE_LABEL[t.role!].toLowerCase()}. {joining ? "Enter the password of your GymDost account." : "Choose a password to start."}</> : `For ${t.name}. You'll be signed out on other devices.`}
      button={t.kind === "invite" ? "Join" : "Save password"}
      onSubmit={async (f) => { const r = await api.post<{ mfa: boolean }>("/api/auth/link", { token, password: f.get("password") }); location.href = r.mfa ? "/login" : "/app"; }}>
      <Field label="Password" hint={joining ? undefined : "At least 8 characters."}><input name="password" type="password" className={inputCls} autoComplete={joining ? "current-password" : "new-password"} required minLength={8} autoFocus /></Field>
    </AuthForm>
  );
}
