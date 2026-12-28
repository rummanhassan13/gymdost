"use client";
import { ChevronDown } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import { act, api, ApiError, useApi } from "@/lib/api";
import { addMonths, diffDays, isIsoDate } from "@/lib/dates";
import { digitsOnly, displayPhone, fmtDate, fmtLongDate, normalisePhone, pkr } from "@/lib/format";
import { cheaperPlan, everyMonths } from "@/lib/members";
import { LANG_LABEL } from "@/lib/templates";
import { toast } from "@/lib/toast";
import type { Lang, Member, Plan, Staff } from "@/lib/types";
import { Waiting } from "./phone/kit";
import { SheetFoot } from "./phone/sheet";
import { usePhone } from "./phone/use-phone";
import { useCan, useGym, useToday } from "./session";
import { Button, cx, Empty, Field, inputCls, Modal } from "./ui";

/** Adds a member, or changes one when `member` is given. Mount it only while it's open. */
export function MemberFormModal({ member, onClose, onSaved, onOpenExisting }: {
  member?: Member;
  onClose: () => void;
  onSaved?: (m: Member, takePayment: boolean) => void;
  /** Someone with this name and phone is already in the records: show them instead. */
  onOpenExisting?: (id: string) => void;
}) {
  const title = member ? `Change ${member.name}` : "Add a member";
  const { data: plans, error } = useApi<Plan[]>("/api/plans");
  const usable = plans?.filter((p) => p.active || p.id === member?.planId);
  const phone = usePhone();
  // On a phone a swipe or Back closes a sheet too easily: once something was typed, it asks first.
  const typed = useRef(false);
  const [sure, setSure] = useState(false);
  const leave = useCallback(() => { if (phone && typed.current) setSure(true); else onClose(); }, [phone, onClose]);
  return (
    <Modal open onClose={leave} title={title} width={560}>
      {error && !plans ? <Empty title="Plans couldn't be loaded" body={error.message} />
        : !usable ? (phone ? <Waiting rows={4} /> : <p className="py-8 text-center text-sm text-ink-3">Loading…</p>)
        : !usable.length ? <Empty title="Add a plan first" body="Members need a plan with a fee. The owner or manager can add one in Settings." />
        : <Form member={member} plans={usable} onClose={onClose} onSaved={onSaved} onOpenExisting={onOpenExisting} onType={() => { typed.current = true; }} ask={sure ? () => setSure(false) : undefined} />}
    </Modal>
  );
}

function Form({ member: m, plans, onClose, onSaved, onOpenExisting, onType, ask }: Parameters<typeof MemberFormModal>[0] & { plans: Plan[]; onType: () => void; /** Set while we ask whether to throw away what was typed; call it to go on typing */ ask?: () => void }) {
  const id = useId(), phoneApp = usePhone();
  const [more, setMore] = useState(!!m);
  const today = useToday();
  const gym = useGym();
  const boss = useCan("override");
  const canPay = useCan("payments");
  const { data: staff } = useApi<Staff[]>("/api/staff");
  const trainers = staff?.filter((s) => s.role === "trainer" && (s.active || s.id === m?.trainerId)) ?? [];

  const [name, setName] = useState(m?.name ?? "");
  const [phone, setPhone] = useState(m?.phone ? displayPhone(m.phone) : "");
  const [gender, setGender] = useState<string>(m?.gender ?? "");
  const [planId, setPlanId] = useState(m?.planId ?? plans[0].id);
  const [special, setSpecial] = useState(m?.customPrice != null ? String(m.customPrice) : "");
  const [trainerId, setTrainerId] = useState(m?.trainerId ?? "");
  const [start, setStart] = useState(m?.joinDate ?? today);
  const [paidUntil, setPaidUntil] = useState<string | null>(null); // null: they still owe the first fee
  const [lang, setLang] = useState<Lang>(m?.lang ?? gym.defaultLang);
  const [optIn, setOptIn] = useState(m?.optIn ?? false) /* they have to agree first */;
  const [notes, setNotes] = useState(m?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState<{ id: string; message: string } | null>(null);

  const plan = plans.find((p) => p.id === planId)!;
  const norm = phone.trim() ? normalisePhone(phone) : null;
  const phoneOk = !phone.trim() || !!norm;
  const fee = special ? Number(special) : plan.price;
  // The desk can't give free days, so for them a future start still means the fee is due today.
  const due = paidUntil ?? (start > today && !boss ? today : start);
  const datesOk = isIsoDate(start) && isIsoDate(due);
  const planLocked = !!m && m.customPrice != null && !boss;
  const current = m && plans.find((p) => p.id === m.planId);
  const cheaper = (p: (typeof plans)[number]) => !boss && !!current && p.id !== current.id && cheaperPlan(p, current);
  const newTerms = !!m && (planId !== m.planId || (boss && (special ? Number(special) : null) !== m.customPrice));

  const choosePlan = (id: string) => {
    setPlanId(id);
    // A special price was agreed for the old plan, so it doesn't carry over by itself.
    if (m && special === String(m.customPrice ?? "")) setSpecial(id === m.planId && m.customPrice != null ? String(m.customPrice) : "");
  };

  const save = async (takePayment: boolean) => {
    setBusy(true);
    setExisting(null);
    const all = {
      name: name.trim(), phone: norm, gender: (gender || null) as "M" | "F" | null, planId, trainerId: trainerId || null, joinDate: start, lang, optIn: optIn && !!norm, notes: notes.trim(),
      ...(boss ? { customPrice: special ? Number(special) : null } : {}),
    };
    const saved = await act(async () => {
      try {
        if (!m) return await api.post<Member>("/api/members", { ...all, dueDate: due });
        const changed = Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== m[k as keyof Member]));
        // Say it when the special price goes together with the old plan
        if (boss && planId !== m.planId) changed.customPrice = all.customPrice ?? null;
        return await api.patch<Member>(`/api/members/${m.id}`, changed);
      } catch (e) {
        if (e instanceof ApiError && e.data?.memberId && onOpenExisting) { setExisting({ id: e.data.memberId, message: e.message }); return null; }
        throw e;
      }
    });
    setBusy(false);
    if (!saved) return;
    toast(m ? { tone: "ok", title: "Details saved" } : { tone: "ok", title: `${saved.name} added`, body: `Their number is ${saved.code}. Use it to enrol their fingerprint on the door device.` });
    onSaved?.(saved, takePayment);
    onClose();
  };
  const blocked = busy || name.trim().length < 2 || !phoneOk || !datesOk;

  const f = {
    name: <Field label="Full name"><input className={inputCls} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="words" enterKeyHint="done" /></Field>,
    phone: (
      <Field label="WhatsApp number" hint={phoneOk ? "Leave empty if they have none" : "Enter a Pakistani mobile number like 0300 1234567"}>
        <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" inputMode="tel" autoComplete="off" enterKeyHint="done" />
      </Field>
    ),
    gender: (
      <Field label="Gender">
        <select className={inputCls} value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="">Not said</option><option value="M">Male</option><option value="F">Female</option>
        </select>
      </Field>
    ),
    plan: (
      <Field label="Plan" hint={planLocked ? "They have a special price, so only the owner or manager can change the plan" : undefined}>
        <select className={inputCls} value={planId} disabled={planLocked} onChange={(e) => choosePlan(e.target.value)}>
          {plans.map((p) => <option key={p.id} value={p.id} disabled={cheaper(p)}>{p.name} · {pkr(p.price)}{p.active ? "" : " (retired)"}{cheaper(p) ? " (owner or manager only)" : ""}</option>)}
        </select>
      </Field>
    ),
    special: boss && (
      <Field label="Special price (PKR)" hint="Leave empty for the plan's price">
        <input className={inputCls} inputMode="numeric" enterKeyHint="done" value={special} placeholder={String(plan.price)} onChange={(e) => setSpecial(digitsOnly(e.target.value).slice(0, 8))} />
      </Field>
    ),
    start: <Field label={m ? "Member since" : "Start date"}><input type="date" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} /></Field>,
    firstFee: !m && boss && (
      <Field label="First fee">
        <select className={inputCls} value={paidUntil === null ? "due" : "paid"} onChange={(e) => setPaidUntil(e.target.value === "due" ? null : addMonths(isIsoDate(start) ? start : today, plan.months))}>
          <option value="due">Not paid yet</option><option value="paid">Already paid before Nafaro</option>
        </select>
      </Field>
    ),
    paidUntil: paidUntil !== null && <Field label="Paid until" hint="Their next fee is due on this day"><input type="date" className={inputCls} value={paidUntil} onChange={(e) => setPaidUntil(e.target.value)} /></Field>,
    trainer: (trainers.length > 0 || m?.trainerId) && (
      <Field label="Trainer">
        <select className={inputCls} value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
          <option value="">No trainer</option>
          {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? "" : " (no longer here)"}</option>)}
        </select>
      </Field>
    ),
    lang: (
      <Field label="Message language">
        <select className={inputCls} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
          {Object.entries(LANG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
    ),
    notes: <Field label="Notes" hint="Their trainer can read this too"><textarea className={`${inputCls} h-auto min-h-[64px] py-2 app:h-auto app:min-h-[92px] app:py-3`} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></Field>,
    optIn: (
      <label className="flex items-start gap-3 text-sm app:rounded-[14px] app:bg-chalk app:p-4 app:text-[15px] app:leading-snug">
        <input type="checkbox" checked={optIn && !!phone.trim()} disabled={!phone.trim()} onChange={(e) => setOptIn(e.target.checked)} className="mt-0.5 size-4 accent-[#18252b] app:mt-0 app:size-6 app:shrink-0" />
        <span><span className="font-medium">They agreed to fee reminders and receipts on WhatsApp</span><span className="mt-0.5 block text-ink-3">Ask them first. Without this they get no messages.</span></span>
      </label>
    ),
  };

  // They are in the records already. On a phone this sits above the buttons, where you can't miss it.
  const known = existing && (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-overdue-soft px-3 py-2 text-sm text-overdue app:mb-3 app:rounded-[14px] app:px-4 app:py-3" role="alert">
      <span className="min-w-[200px] flex-1">{existing.message}</span>
      <Button type="button" size="sm" onClick={() => { onOpenExisting!(existing.id); onClose(); }}>Open their record</Button>
    </div>
  );

  return (
    <form id={id} className="space-y-4 app:space-y-5" onChange={onType} onSubmit={(e) => { e.preventDefault(); if (!blocked) void save(false); }}>
      {phoneApp ? (
        <>
          {f.name}{f.phone}{f.optIn}{f.plan}{f.start}{f.firstFee}{f.paidUntil}
          {!m && (
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-12 w-full items-center justify-between gap-3 border-y border-line text-left text-[16px] font-medium">
              <span>More details<span className="block text-[13px] font-normal leading-snug text-ink-3">{["Gender", boss && "special price", f.trainer && "trainer", "language", "notes"].filter(Boolean).join(", ")}</span></span>
              <ChevronDown size={20} aria-hidden className={cx("shrink-0 text-ink-3 transition-transform", more && "rotate-180")} />
            </button>
          )}
          {more && <>{f.gender}{f.special}{f.trainer}{f.lang}{f.notes}</>}
        </>
      ) : (
        <>
          {f.name}
          <div className="grid gap-4 sm:grid-cols-2">{f.phone}{f.gender}{f.plan}{f.special}{f.start}{f.firstFee}{f.paidUntil}{f.trainer}{f.lang}</div>
          {f.notes}
          {f.optIn}
        </>
      )}

      {!m && datesOk && (
        <p className="rounded-[10px] bg-chalk px-3 py-2 text-sm text-ink-2 app:rounded-[14px] app:px-4 app:py-3 app:text-[15px] app:leading-snug">
          {paidUntil !== null
            ? <>Next fee of {pkr(fee)} on {fmtLongDate(due)}, then the same day every {everyMonths(plan.months)}.</>
            : <>First fee of {pkr(fee)} is due {due === today ? "today" : `on ${fmtDate(due)}`}. After that the next one is on {fmtLongDate(addMonths(due, plan.months))}, then the same day every {everyMonths(plan.months)}.</>}
          {diffDays(today, due) > 30 && <span className="mt-1 block text-overdue">That is over 30 days ago, so they will show as lapsed until they pay.</span>}
        </p>
      )}
      {newTerms && (
        <p className="rounded-[10px] bg-marigold-soft px-3 py-2 text-sm text-due app:rounded-[14px] app:px-4 app:py-3 app:text-[15px] app:leading-snug">
          Starts with their next fee, due {fmtLongDate(m.dueDate)}: {pkr(fee)} every {everyMonths(plan.months)}. What they already paid and the due date stay as they are.
          {m.customPrice != null && !special && " The special price ends."}
        </p>
      )}
      {!phoneApp && known}
      <SheetFoot>
        {ask ? (
          <div role="alertdialog" aria-label="Close without saving?">
            <p className="mb-3 text-[15px] leading-snug">Close without saving? What you typed is lost.</p>
            <div className="flex gap-2 [&>*]:flex-1"><Button type="button" variant="danger" onClick={onClose}>Close</Button><Button type="button" variant="dark" onClick={ask}>Keep typing</Button></div>
          </div>
        ) : (
          <>
            {phoneApp && known}
            <div className="flex flex-wrap justify-end gap-2 app:flex-nowrap app:[&>*]:flex-auto app:[&>*]:px-3 app:[&>*]:text-[15px]">
              {!phoneApp && <Button type="button" onClick={onClose}>Cancel</Button>}
              {!m && canPay && paidUntil === null && <Button type="button" disabled={blocked} onClick={() => save(true)}>Add and take payment</Button>}
              <Button variant="dark" type="submit" form={id} disabled={blocked}>{busy ? "Saving…" : m ? "Save" : "Add member"}</Button>
            </div>
          </>
        )}
      </SheetFoot>
    </form>
  );
}
