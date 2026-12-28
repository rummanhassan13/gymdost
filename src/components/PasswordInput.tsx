"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";
import { cx, inputCls } from "./ui";

/** A password field. On a phone, where typing one blind is hard, a button at its end shows what was typed. */
export function PasswordInput({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [seen, setSeen] = useState(false), Icon = seen ? EyeOff : Eye;
  return (
    <span className="relative block">
      <input {...rest} type={seen ? "text" : "password"} className={cx(inputCls, "app:pr-14", className)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {/* Pressing it must not close the keyboard */}
      <button type="button" aria-label="Show password" aria-pressed={seen} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => setSeen(!seen)} className="absolute right-1 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-[10px] text-ink-3 active:bg-chalk app:flex"><Icon size={21} aria-hidden /></button>
    </span>
  );
}
