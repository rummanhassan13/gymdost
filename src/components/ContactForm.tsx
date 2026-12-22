"use client";

import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { normalisePhone } from "@/demo/format";
import { Button, Field, inputCls } from "./ui";

export function ContactForm() {
  const [sent, setSent] = useState(false);
  const [name, setName] = useState("");
  const [gym, setGym] = useState("");
  const [area, setArea] = useState("");
  const [phone, setPhone] = useState("");
  const valid = name.trim() && gym.trim() && normalisePhone(phone);

  if (sent)
    return (
      <div className="anim-rise rounded-[20px] bg-paper p-8 text-center">
        <CheckCircle2 size={34} className="mx-auto text-paid" />
        <p className="mt-3 text-xl font-semibold">Thanks, {name.split(" ")[0]}.</p>
        <p className="mt-1 text-ink-2">We&apos;ll message you on WhatsApp to pick a time to visit {gym}. (Demo form: nothing was sent.)</p>
      </div>
    );

  return (
    <form
      className="grid gap-4 rounded-[20px] bg-paper p-6 sm:grid-cols-2 md:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) setSent(true);
      }}
    >
      <Field label="Your name">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </Field>
      <Field label="WhatsApp number">
        <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" inputMode="tel" autoComplete="tel" />
      </Field>
      <Field label="Gym name">
        <input className={inputCls} value={gym} onChange={(e) => setGym(e.target.value)} />
      </Field>
      <Field label="Area">
        <input className={inputCls} value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Model Town" />
      </Field>
      <div className="sm:col-span-2">
        <Button variant="primary" size="lg" type="submit" disabled={!valid}>
          Book a free setup visit
        </Button>
        <p className="mt-2 text-xs text-ink-3">We come to your gym, import your register and connect the fingerprint machine. About two hours.</p>
      </div>
    </form>
  );
}
