"use client";
import { useState } from "react";
import { act, api, ApiError, useApi } from "@/lib/api";
import { addMonths, diffDays, isIsoDate } from "@/lib/dates";
import { digitsOnly, displayPhone, fmtDate, fmtLongDate, normalisePhone, pkr } from "@/lib/format";
import { cheaperPlan, everyMonths } from "@/lib/members";
import { LANG_LABEL } from "@/lib/templates";
import { toast } from "@/lib/toast";
import type { Lang, Member, Plan, Staff } from "@/lib/types";
import { useCan, useGym, useToday } from "./session";
import { Button, Empty, Field, inputCls, Modal } from "./ui";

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
  return (
    <Modal open onClose={onClose} title={title} width={560}>
      {error && !plans ? <Empty title="Plans couldn't be loaded" body={error.message} />
        : !usable ? <p className="py-8 text-center text-sm text-ink-3">Loading…</p>
        : !usable.length ? <Empty title="Add a plan first" body="Members need a plan with a fee. The owner or manager can add one in Settings." />
        : <Form member={member} plans={usable} onClose={onClose} onSaved={onSaved} onOpenExisting={onOpenExisting} />}
    </Modal>
  );
}

function Form({ member: m, plans, onClose, onSaved, onOpenExisting }: Parameters<typeof MemberFormModal>[0] & { plans: Plan[] }) {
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

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!blocked) void save(false); }}>
      <Field label="Full name"><input className={inputCls} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="WhatsApp number" hint={phoneOk ? "Leave empty if they have none" : "Enter a Pakistani mobile number like 0300 1234567"}>
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" inputMode="tel" autoComplete="off" />
        </Field>
        <Field label="Gender">
          <select className={inputCls} value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="">Not said</option><option value="M">Male</option><option value="F">Female</option>
          </select>
        </Field>
        <Field label="Plan" hint={planLocked ? "They have a special price, so only the owner or manager can change the plan" : undefined}>
          <select className={inputCls} value={planId} disabled={planLocked} onChange={(e) => choosePlan(e.target.value)}>
            {plans.map((p) => <option key={p.id} value={p.id} disabled={cheaper(p)}>{p.name} · {pkr(p.price)}{p.active ? "" : " (retired)"}{cheaper(p) ? " (owner or manager only)" : ""}</option>)}
          </select>
        </Field>
        {boss && (
          <Field label="Special price (PKR)" hint="Leave empty for the plan's price">
            <input className={inputCls} inputMode="numeric" value={special} placeholder={String(plan.price)} onChange={(e) => setSpecial(digitsOnly(e.target.value).slice(0, 8))} />
          </Field>
        )}
        <Field label={m ? "Member since" : "Start date"}><input type="date" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        {!m && boss && (
          <Field label="First fee">
            <select className={inputCls} value={paidUntil === null ? "due" : "paid"} onChange={(e) => setPaidUntil(e.target.value === "due" ? null : addMonths(isIsoDate(start) ? start : today, plan.months))}>
              <option value="due">Not paid yet</option><option value="paid">Already paid before Nafaro</option>
            </select>
          </Field>
        )}
        {paidUntil !== null && <Field label="Paid until" hint="Their next fee is due on this day"><input type="date" className={inputCls} value={paidUntil} onChange={(e) => setPaidUntil(e.target.value)} /></Field>}
        {(trainers.length > 0 || m?.trainerId) && (
          <Field label="Trainer">
            <select className={inputCls} value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
              <option value="">No trainer</option>
              {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? "" : " (no longer here)"}</option>)}
            </select>
          </Field>
        )}
        <Field label="Message language">
          <select className={inputCls} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {Object.entries(LANG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Notes" hint="Their trainer can read this too"><textarea className={`${inputCls} h-auto min-h-[64px] py-2`} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></Field>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={optIn && !!phone.trim()} disabled={!phone.trim()} onChange={(e) => setOptIn(e.target.checked)} className="mt-0.5 size-4 accent-[#18252b]" />
        <span><span className="font-medium">They agreed to fee reminders and receipts on WhatsApp</span><span className="mt-0.5 block text-ink-3">Ask them first. Without this they get no messages.</span></span>
      </label>

      {!m && datesOk && (
        <p className="rounded-[10px] bg-chalk px-3 py-2 text-sm text-ink-2">
          {paidUntil !== null
            ? <>Next fee of {pkr(fee)} on {fmtLongDate(due)}, then the same day every {everyMonths(plan.months)}.</>
            : <>First fee of {pkr(fee)} is due {due === today ? "today" : `on ${fmtDate(due)}`}. After that the next one is on {fmtLongDate(addMonths(due, plan.months))}, then the same day every {everyMonths(plan.months)}.</>}
          {diffDays(today, due) > 30 && <span className="mt-1 block text-overdue">That is over 30 days ago, so they will show as lapsed until they pay.</span>}
        </p>
      )}
      {newTerms && (
        <p className="rounded-[10px] bg-marigold-soft px-3 py-2 text-sm text-due">
          Starts with their next fee, due {fmtLongDate(m.dueDate)}: {pkr(fee)} every {everyMonths(plan.months)}. What they already paid and the due date stay as they are.
          {m.customPrice != null && !special && " The special price ends."}
        </p>
      )}
      {existing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-overdue-soft px-3 py-2 text-sm text-overdue" role="alert">
          <span className="min-w-[200px] flex-1">{existing.message}</span>
          <Button type="button" size="sm" onClick={() => { onOpenExisting!(existing.id); onClose(); }}>Open their record</Button>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={onClose}>Cancel</Button>
        {!m && canPay && paidUntil === null && <Button type="button" disabled={blocked} onClick={() => save(true)}>Add and take payment</Button>}
        <Button variant="dark" type="submit" disabled={blocked}>{busy ? "Saving…" : m ? "Save" : "Add member"}</Button>
      </div>
    </form>
  );
}
