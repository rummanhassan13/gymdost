import { redirect } from "next/navigation";
import { afterSignIn } from "@/lib/after-sign-in";
import { getSession } from "@/server/auth";
import { loadMe } from "@/server/me";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

/** Where somebody who is signed in already belongs, or null: then the form shows. */
async function signedInTo(next: string | undefined) {
  try {
    const session = await getSession();
    if (!session) return null;
    // Without a gym there is nowhere to go but here: /no-gym sends people to this page to use another account.
    const me = session.isPlatformAdmin ? null : await loadMe(session);
    return me?.waiting ? "/waiting" : !me || me.gym ? afterSignIn(next, session.isPlatformAdmin) : null;
  } catch { return null; } // the form says what is wrong when they try
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const to = await signedInTo(typeof next === "string" ? next : undefined);
  if (to) redirect(to);
  return <LoginForm />;
}
