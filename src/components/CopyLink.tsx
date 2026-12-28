"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button, inputCls } from "./ui";

/** Opens WhatsApp with the words filled in. Without a phone number, WhatsApp asks who to send it to. */
export const waLink = (phone: string | null | undefined, text: string) => `https://wa.me/${(phone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

/** A private link to pass on: copy it, or send it on WhatsApp from this phone or computer. */
export function CopyLink({ url, phone, message }: { url: string; phone?: string | null; message: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <input readOnly aria-label="Link" className={`${inputCls} font-mono text-xs`} value={url} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2 app:[&>*]:flex-1">
        <Button onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the box above can be copied by hand */ } }}>
          {copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy link</>}
        </Button>
        <a href={waLink(phone, `${message}\n${url}`)} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-[10px] bg-wa px-4 text-sm font-medium text-white hover:bg-[#186b42] app:h-12 app:justify-center app:whitespace-nowrap app:rounded-[12px] app:text-[16px]">Send on WhatsApp</a>
      </div>
    </div>
  );
}
