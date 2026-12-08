"use client";

import { CheckCircle2, Hand, Phone, Radio, ShieldCheck, Smartphone } from "lucide-react";
import { useMemo, useState } from "react";
import { Bubble } from "@/components/gym";
import { Button, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill, Tabs, cx } from "@/components/ui";
import { displayPhone, fmtDateTime, normalisePhone, pkr } from "@/lib/format";
import { useStore } from "@/lib/store";
import { fill, LANG_LABEL, TEMPLATE_BILLING, TEMPLATE_LABEL } from "@/lib/templates";
import type { Lang, TemplateKey, WaMode } from "@/lib/types";

const MODES: { id: WaMode; title: string; icon: typeof Hand; body: string; cost: string }[] = [
  {
    id: "click",
    icon: Hand,
    title: "Click to send",
    body: "Reminders are lined up each morning. Staff tap Send and WhatsApp opens on the gym phone with the message ready.",
    cost: "No message fees · not automatic",
  },
  {
    id: "shared",
    icon: Radio,
    title: "GymDost number",
    body: "Sent automatically from our verified WhatsApp number, with your gym's name at the start of every message.",
    cost: "≈ PKR 4 per reminder · live today",
  },
  {
    id: "own",
    icon: Smartphone,
    title: "Your gym's number",
    body: "Sent automatically from your own WhatsApp Business number. You keep using the app on your phone as usual.",
    cost: "≈ PKR 4 per reminder · 10-minute setup",
  },
];

export default function WhatsAppPage() {
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const messages = useStore((s) => s.messages);
  const members = useStore((s) => s.members);
  const { setSettings, setTemplate, connectOwnNumber, toast } = useStore.getState();
  const [tpl, setTpl] = useState<TemplateKey>("before");
  const [lang, setLang] = useState<Lang>("roman");
  const [connect, setConnect] = useState(false);
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const month = useMemo(() => {
    const now = new Date();
    const mine = messages.filter((m) => {
      const d = new Date(m.at);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    return {
      paid: mine.filter((m) => m.costPKR > 0).length,
      free: mine.filter((m) => m.costPKR === 0 && m.status !== "failed").length,
      cost: mine.reduce((a, m) => a + m.costPKR, 0),
      replied: mine.filter((m) => m.status === "replied").length,
      read: mine.filter((m) => m.status === "read" || m.status === "replied").length,
      total: mine.length,
    };
  }, [messages]);

  const sample = fill(templates[tpl][lang], {
    name: "Ali",
    gym: settings.gymName,
    date: "12 Dec",
    amount: "5,000",
    raast: settings.raastId,
    grace: settings.graceDays,
    until: "12 Jan",
  });

  return (
    <>
      <PageHead title="WhatsApp" sub="How reminders and receipts reach your members, what they say, and what it costs." />

      <Panel>
        <PanelHead title="Sending from" sub="You can switch at any time. Members' replies always come back to the payment inbox." />
        <div className="grid gap-3 p-4 md:grid-cols-3">
          {MODES.map(({ id, icon: Icon, title, body, cost }) => {
            const active = settings.waMode === id;
            const needsConnect = id === "own" && settings.ownNumberStatus !== "connected";
            return (
              <div key={id} className={cx("flex flex-col rounded-[14px] border p-4", active ? "border-iron bg-chalk" : "border-line")}>
                <div className="flex items-center justify-between">
                  <Icon size={22} className="text-ink-2" />
                  {active && <Pill tone="dark">In use</Pill>}
                </div>
                <h3 className="mt-3 text-[16px] font-semibold">{title}</h3>
                <p className="mt-1 flex-1 text-sm text-ink-2">{body}</p>
                {id === "own" && settings.ownNumberStatus === "connected" && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-paid">
                    <CheckCircle2 size={15} /> {displayPhone(settings.ownNumber!)} connected
                  </p>
                )}
                <p className="mt-3 text-xs text-ink-3">{cost}</p>
                <div className="mt-3">
                  {needsConnect ? (
                    <Button size="sm" variant="wa" onClick={() => setConnect(true)}>
                      <Phone size={14} /> Connect your number
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant={active ? "outline" : "dark"}
                      disabled={active}
                      onClick={() => {
                        setSettings({ waMode: id });
                        toast({ title: `Now sending: ${title}`, tone: "info" });
                      }}
                    >
                      {active ? "Selected" : "Use this"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Panel>
          <PanelHead
            title="Messages"
            sub="Approved by Meta as utility templates. Each member gets their own language."
            action={<Pill tone="ok"><ShieldCheck size={12} /> Approved</Pill>}
          />
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap gap-2">
              <Tabs value={tpl} onChange={setTpl} items={(Object.keys(TEMPLATE_LABEL) as TemplateKey[]).map((k) => ({ value: k, label: TEMPLATE_LABEL[k] }))} />
            </div>
            <Tabs value={lang} onChange={setLang} items={(Object.keys(LANG_LABEL) as Lang[]).map((k) => ({ value: k, label: LANG_LABEL[k] }))} />
            <Field label="Text" hint="Words in {curly brackets} are filled in for each member. Edits go to Meta for re-approval, usually within minutes.">
              <textarea
                className={cx(inputCls, "h-32 py-2 leading-relaxed", lang === "ur" && "urdu text-right")}
                value={templates[tpl][lang]}
                onChange={(e) => setTemplate(tpl, lang, e.target.value)}
                dir={lang === "ur" ? "rtl" : "ltr"}
              />
            </Field>
            <div className="rounded-[14px] bg-[#efeae2] p-4">
              <p className="mb-2 text-xs text-ink-3">
                Preview · {TEMPLATE_BILLING[tpl] === "paid" ? "paid template, ≈ PKR 4.2" : "sent inside the member's reply window, free"}
              </p>
              <Bubble text={sample} lang={lang} />
            </div>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel>
            <PanelHead title="Schedule" />
            <div className="grid grid-cols-2 gap-4 p-5">
              <Field label="First reminder">
                <select className={inputCls} value={settings.rules.daysBefore} onChange={(e) => setSettings({ rules: { ...settings.rules, daysBefore: Number(e.target.value) } })}>
                  {[1, 2, 3, 5, 7].map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? "day" : "days"} before
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Follow-up">
                <select className={inputCls} value={settings.rules.daysAfter} onChange={(e) => setSettings({ rules: { ...settings.rules, daysAfter: Number(e.target.value) } })}>
                  {[1, 2, 3, 5].map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? "day" : "days"} after
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Door pauses after">
                <select className={inputCls} value={settings.graceDays} onChange={(e) => setSettings({ graceDays: Number(e.target.value) })}>
                  {[0, 1, 2, 3, 5, 7].map((d) => (
                    <option key={d} value={d}>
                      {d === 0 ? "On the due date" : `${d} days late`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="New members' language">
                <select className={inputCls} value={settings.defaultLang} onChange={(e) => setSettings({ defaultLang: e.target.value as Lang })}>
                  {Object.entries(LANG_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="col-span-2 flex items-center gap-3 text-sm">
                <input type="checkbox" className="size-4 accent-[#18252b]" checked={settings.rules.onDay} onChange={(e) => setSettings({ rules: { ...settings.rules, onDay: e.target.checked } })} />
                Also remind on the renewal day
              </label>
            </div>
          </Panel>
          <Panel>
            <PanelHead title="This month" sub="Only reminders cost money. Replies and receipts inside a member's reply window are free." />
            <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
              <div>
                <dt className="text-xs text-ink-3">Paid reminders</dt>
                <dd className="font-display text-[26px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{month.paid}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Meta fees so far</dt>
                <dd className="font-display text-[26px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>{pkr(month.cost)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Free receipts and replies</dt>
                <dd>{month.free}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Read or replied</dt>
                <dd>{month.total ? Math.round((month.read / month.total) * 100) : 0}%</dd>
              </div>
            </dl>
          </Panel>
        </div>
      </div>

      <Panel className="mt-4 overflow-hidden">
        <PanelHead title="Message log" sub="Last 40 messages" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr className="border-b border-line">
                <th className="px-5 py-2.5 font-medium">When</th>
                <th className="px-2 py-2.5 font-medium">Member</th>
                <th className="px-2 py-2.5 font-medium">Message</th>
                <th className="px-2 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {messages.slice(0, 40).map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-2.5 text-ink-2">{fmtDateTime(m.at)}</td>
                  <td className="px-2 py-2.5">{byId.get(m.memberId)?.name}</td>
                  <td className="px-2 py-2.5">
                    {TEMPLATE_LABEL[m.template]} <span className="text-ink-3">· {LANG_LABEL[m.lang]}</span>
                  </td>
                  <td className="px-2 py-2.5">
                    <Pill tone={m.status === "failed" ? "bad" : m.status === "replied" || m.status === "read" ? "ok" : "neutral"}>
                      {m.status === "failed" ? "Not sent (no opt-in)" : m.status === "opened" ? "Opened on gym phone" : m.status[0].toUpperCase() + m.status.slice(1)}
                    </Pill>
                  </td>
                  <td className="px-5 py-2.5 text-right text-ink-2">{m.costPKR ? `PKR ${m.costPKR.toFixed(1)}` : "Free"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {connect && (
        <ConnectNumber
          onClose={() => setConnect(false)}
          onDone={(n) => {
            connectOwnNumber(n);
            setConnect(false);
            toast({ title: "Your number is connected", body: "Reminders now go out from your gym's own WhatsApp.", tone: "ok" });
          }}
          gym={settings.gymName}
        />
      )}
    </>
  );
}

const STEPS = ["Log in with Facebook", "Choose your business", "Enter your WhatsApp number", "Confirm the code", "Done"];

function ConnectNumber({ onClose, onDone, gym }: { onClose: () => void; onDone: (n: string) => void; gym: string }) {
  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const norm = normalisePhone(phone);
  return (
    <Modal open onClose={onClose} title="Connect your gym's WhatsApp number" width={540}>
      <ol className="mb-5 flex gap-1.5" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className={cx("h-1.5 flex-1 rounded-full", i <= step ? "bg-wa" : "bg-line")} aria-current={i === step ? "step" : undefined}>
            <span className="sr-only">{s}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink-3">
        Step {step + 1} of {STEPS.length} · This is a simulation of Meta&apos;s sign-up window
      </p>
      <h3 className="mt-1 text-lg font-semibold">{STEPS[step]}</h3>

      {step === 0 && (
        <div className="mt-3 space-y-4 text-sm text-ink-2">
          <p>Meta needs the gym owner to approve this personally. It takes about 10 minutes, and we usually do it together during the setup visit.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>You keep using the WhatsApp Business app on your phone, with all your chats.</li>
            <li>The number and the WhatsApp account stay yours. You can disconnect any time.</li>
            <li>GymDost can send messages and read replies. It can&apos;t read your other chats from the app.</li>
          </ul>
          <Button variant="dark" onClick={() => setStep(1)}>
            Continue with Facebook
          </Button>
        </div>
      )}
      {step === 1 && (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-ink-2">Pick the Meta business portfolio for your gym, or make a new one.</p>
          <button className="flex w-full items-center justify-between rounded-[12px] border border-iron bg-chalk p-3 text-left" onClick={() => setStep(2)}>
            <span>
              <span className="block font-medium">{gym}</span>
              <span className="text-xs text-ink-3">Business portfolio · pre-filled from your GymDost profile</span>
            </span>
            <span className="text-xs">Select</span>
          </button>
          <button className="w-full rounded-[12px] border border-dashed border-line-strong p-3 text-left text-ink-2" onClick={() => setStep(2)}>
            Create a new business portfolio
          </button>
        </div>
      )}
      {step === 2 && (
        <div className="mt-3 space-y-4">
          <Field label="WhatsApp Business number" hint="The number already on your WhatsApp Business app. It stays on your phone.">
            <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" inputMode="tel" />
          </Field>
          <Button variant="dark" disabled={!norm} onClick={() => setStep(3)}>
            Send code
          </Button>
        </div>
      )}
      {step === 3 && (
        <div className="mt-3 space-y-4">
          <p className="text-sm text-ink-2">A code was sent to {norm && displayPhone(norm)} inside the WhatsApp Business app. For this demo, type any 6 digits.</p>
          <Field label="Code">
            <input className={inputCls} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="123456" />
          </Field>
          <Button variant="dark" disabled={code.length !== 6} onClick={() => setStep(4)}>
            Confirm
          </Button>
        </div>
      )}
      {step === 4 && (
        <div className="mt-3 space-y-4 text-sm">
          <p className="flex items-center gap-2 text-paid">
            <CheckCircle2 size={18} /> {norm && displayPhone(norm)} is connected to GymDost.
          </p>
          <p className="text-ink-2">Your message templates are being submitted to Meta for your number. Until they&apos;re approved, reminders keep going out from the GymDost number.</p>
          <Button variant="wa" onClick={() => onDone(norm!)}>
            Start sending from my number
          </Button>
        </div>
      )}
    </Modal>
  );
}
