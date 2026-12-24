"use client";

import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { normalisePhone } from "@/lib/format";
import { Button, Field, inputCls } from "./ui";

export function ContactForm() {
  const [f, setF] = useState({ name: "", phone: "", gym: "", city: "", note: "", website: "" });
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const valid = f.name.trim().length > 1 && f.gym.trim() && normalisePhone(f.phone);

  if (state === "sent")
    return (
      <div className="anim-rise rounded-[20px] bg-paper p-8 text-center" role="status">
        <CheckCircle2 size={34} className="mx-auto text-paid" />
        <p className="mt-3 text-xl font-semibold">Thanks, {f.name.trim().split(" ")[0]}.</p>
        <p className="mt-1 text-ink-2">We have your number and will message you on WhatsApp to pick a time to visit {f.gym}.</p>
      </div>
    );

  return (
    <form
      className="grid gap-4 rounded-[20px] bg-paper p-6 sm:grid-cols-2 md:p-8"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || state === "busy") return;
        setState("busy"); setError("");
        try { await api.post("/api/leads", f); setState("sent"); } catch (x) {
          setError(x instanceof ApiError ? x.message : "Something went wrong. Try again.");
          setState("idle");
        }
      }}
    >
      <Field label="Your name"><input className={inputCls} value={f.name} maxLength={120} onChange={set("name")} autoComplete="name" /></Field>
      <Field label="WhatsApp number"><input className={inputCls} value={f.phone} onChange={set("phone")} placeholder="0300 1234567" inputMode="tel" autoComplete="tel" /></Field>
      <Field label="Gym name"><input className={inputCls} value={f.gym} maxLength={120} onChange={set("gym")} /></Field>
      <Field label="Area and city"><input className={inputCls} value={f.city} maxLength={80} onChange={set("city")} placeholder="e.g. Model Town, Lahore" /></Field>
      <div className="sm:col-span-2"><Field label="Anything we should know? (optional)"><input className={inputCls} value={f.note} maxLength={1000} onChange={set("note")} placeholder="Number of members, fingerprint machine model" /></Field></div>
      {/* Only form-filling bots see this one */}
      <div aria-hidden className="absolute left-[-9999px] h-0 overflow-hidden"><label>Leave this empty<input tabIndex={-1} autoComplete="off" name="website" value={f.website} onChange={set("website")} /></label></div>
      <div className="sm:col-span-2">
        {error && <p role="alert" className="mb-3 rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue">{error}</p>}
        <Button variant="dark" size="lg" type="submit" disabled={!valid || state === "busy"}>{state === "busy" ? "Sending…" : "Book a setup visit"}</Button>
        <p className="mt-2 text-[13px] text-ink-3">We come to your gym, import your register and connect the fingerprint machine. About two hours. We use your number only to answer you.</p>
      </div>
    </form>
  );
}
