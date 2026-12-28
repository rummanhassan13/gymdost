import type { ReactNode } from "react";
import { LogoMark } from "./Logo";

/** A page that says why there's nothing here, and how to go on. */
export function Stop({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col items-center justify-center gap-4 px-6 text-center">
      <LogoMark size={40} />
      <h1 className="text-[26px] font-extrabold tracking-[-0.028em]">{title}</h1>
      <p className="text-ink-2">{body}</p>
      <div className="mt-1 flex flex-wrap justify-center gap-2">{children}</div>
    </main>
  );
}
export const stopLink = "inline-flex h-10 items-center rounded-[10px] bg-iron px-4 text-sm font-medium text-white hover:bg-iron-2";
