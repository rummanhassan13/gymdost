"use client";

import { Ban, DoorOpen, MessageCircle, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { MemberDrawer, ReminderModal } from "@/components/gym";
import { Avatar, Button, Empty, Field, inputCls, Modal, PageHead, Panel, StatusBadge, Tabs, cx } from "@/components/ui";
import { addMonths, displayPhone, fmtDate, isoDate, normalisePhone, pkr, relDay } from "@/lib/format";
import { memberStatus, type MemberStatus } from "@/lib/status";
import { useStore } from "@/lib/store";
import type { Lang } from "@/lib/types";

type Filter = "all" | "due" | "overdue" | "active" | "frozen" | "lapsed" | "risk";

export default function MembersPage() {
  const members = useStore((s) => s.members);
  const plans = useStore((s) => s.plans);
  const addMember = useStore((s) => s.addMember);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [plan, setPlan] = useState("all");
  const [drawer, setDrawer] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remind, setRemind] = useState(false);
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => {
    const now = new Date();
    return members
      .map((m) => ({ m, s: memberStatus(m, now) as MemberStatus }))
      .filter(({ m, s }) => {
        if (q && !(m.name.toLowerCase().includes(q.toLowerCase()) || m.phone.includes(q.replace(/^0/, "").replace(/\s/g, "")) || m.code.includes(q))) return false;
        if (plan !== "all" && m.planId !== plan) return false;
        if (filter === "due") return s === "due_today" || s === "due_soon";
        if (filter === "overdue") return s === "overdue";
        if (filter === "active") return s === "active" || s === "due_soon" || s === "due_today";
        if (filter === "frozen") return s === "frozen";
        if (filter === "lapsed") return s === "lapsed";
        if (filter === "risk") return (s === "active" || s === "due_soon") && m.visits30 <= 3;
        return true;
      })
      // Soonest renewal first; lapsed members go to the bottom so the list starts with people who still train here
      .sort((a, b) => Number(a.s === "lapsed") - Number(b.s === "lapsed") || a.m.renewalDate.localeCompare(b.m.renewalDate));
  }, [members, q, filter, plan]);

  const counts = useMemo(() => {
    const st = members.map((m) => ({ m, s: memberStatus(m) }));
    return {
      all: st.length,
      due: st.filter((x) => x.s === "due_today" || x.s === "due_soon").length,
      overdue: st.filter((x) => x.s === "overdue").length,
      frozen: st.filter((x) => x.s === "frozen").length,
      lapsed: st.filter((x) => x.s === "lapsed").length,
      risk: st.filter((x) => (x.s === "active" || x.s === "due_soon") && x.m.visits30 <= 3).length,
    };
  }, [members]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allSel = rows.length > 0 && rows.every((r) => selected.has(r.m.id));

  return (
    <>
      <PageHead
        title="Members"
        sub={`${counts.all} on the books. Renewal dates follow each member's own sign-up day.`}
        action={
          <Button variant="dark" onClick={() => setAdding(true)}>
            <UserPlus size={16} /> Add member
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className={cx(inputCls, "pl-9")} placeholder="Search name, phone or device ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
        </div>
        <select className={cx(inputCls, "w-auto")} value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Filter by plan">
          <option value="all">All plans</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="mb-4 overflow-x-auto">
        <Tabs
          value={filter}
          onChange={setFilter}
          items={[
            { value: "all", label: `All ${counts.all}` },
            { value: "due", label: `Due this week ${counts.due}` },
            { value: "overdue", label: `Overdue ${counts.overdue}` },
            { value: "risk", label: `Coming less ${counts.risk}` },
            { value: "frozen", label: `Frozen ${counts.frozen}` },
            { value: "lapsed", label: `Lapsed ${counts.lapsed}` },
          ]}
        />
      </div>

      {selected.size > 0 && (
        <div className="anim-rise mb-3 flex items-center gap-3 rounded-[12px] bg-iron px-4 py-2.5 text-sm text-white">
          <span className="flex-1">{selected.size} selected</span>
          <button className="text-white/70 hover:text-white" onClick={() => setSelected(new Set())}>
            Clear
          </button>
          <Button size="sm" variant="primary" onClick={() => setRemind(true)}>
            <MessageCircle size={15} /> Send reminder
          </Button>
        </div>
      )}

      <Panel className="overflow-hidden">
        {rows.length === 0 ? (
          <Empty title="No members match" body="Try a different search or filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b border-line bg-chalk/60 text-left text-xs text-ink-3">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={allSel}
                      onChange={() => setSelected(allSel ? new Set() : new Set(rows.map((r) => r.m.id)))}
                      className="size-4 accent-[#18252b]"
                    />
                  </th>
                  <th className="px-2 py-3 font-medium">Member</th>
                  <th className="px-2 py-3 font-medium">Plan</th>
                  <th className="px-2 py-3 font-medium">Renewal</th>
                  <th className="px-2 py-3 font-medium">Status</th>
                  <th className="px-2 py-3 text-right font-medium">Visits (30d)</th>
                  <th className="px-4 py-3 font-medium">Door</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ m, s }) => {
                  const p = plans.find((x) => x.id === m.planId)!;
                  return (
                    <tr key={m.id} className="cursor-pointer hover:bg-chalk/60" onClick={() => setDrawer(m.id)}>
                      <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${m.name}`} checked={selected.has(m.id)} onChange={() => toggle(m.id)} className="size-4 accent-[#18252b]" />
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-3">
                          <Avatar name={m.name} size={32} />
                          <div>
                            <p className="font-medium">{m.name}</p>
                            <p className="text-xs text-ink-3">
                              {displayPhone(m.phone)} · ID {m.code}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <p>{p.name}</p>
                        <p className="text-xs text-ink-3">{pkr(p.price)}</p>
                      </td>
                      <td className="px-2 py-2.5">
                        <p>{fmtDate(m.renewalDate)}</p>
                        <p className="text-xs text-ink-3">{relDay(m.renewalDate)}</p>
                      </td>
                      <td className="px-2 py-2.5">
                        <StatusBadge status={s} />
                      </td>
                      <td className={cx("px-2 py-2.5 text-right", m.visits30 <= 3 && s !== "lapsed" && s !== "frozen" && "font-medium text-due")}>{m.visits30}</td>
                      <td className="px-4 py-2.5">
                        {m.deviceEnabled ? (
                          <span className="inline-flex items-center gap-1 text-paid">
                            <DoorOpen size={14} /> On
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-overdue">
                            <Ban size={14} /> Paused
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      {remind && (
        <ReminderModal
          open
          onClose={() => {
            setRemind(false);
            setSelected(new Set());
          }}
          memberIds={[...selected]}
        />
      )}
      <AddMemberModal
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={(data) => {
          const id = addMember(data);
          setAdding(false);
          setDrawer(id);
          useStore.getState().toast({ title: `${data.name} added`, body: "Enrol their fingerprint on the device using the device ID shown.", tone: "ok" });
        }}
        plans={plans}
      />
    </>
  );
}

function AddMemberModal({
  open,
  onClose,
  onAdd,
  plans,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (d: Parameters<ReturnType<typeof useStore.getState>["addMember"]>[0]) => void;
  plans: { id: string; name: string; price: number; months: number }[];
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [planId, setPlanId] = useState(plans[0].id);
  const [start, setStart] = useState(isoDate(new Date()));
  const [lang, setLang] = useState<Lang>("roman");
  const [optIn, setOptIn] = useState(true);
  const norm = normalisePhone(phone);
  const plan = plans.find((p) => p.id === planId)!;
  return (
    <Modal open={open} onClose={onClose} title="Add a member">
      <div className="space-y-4">
        <Field label="Full name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="WhatsApp number" hint={phone && !norm ? "Enter a Pakistani mobile number like 0300 1234567" : undefined}>
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" inputMode="tel" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan">
            <select className={inputCls} value={planId} onChange={(e) => setPlanId(e.target.value)}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {pkr(p.price)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Start date">
            <input type="date" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
        </div>
        <Field label="Message language">
          <select className={inputCls} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="roman">Roman Urdu</option>
            <option value="ur">اردو</option>
            <option value="en">English</option>
          </select>
        </Field>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} className="mt-0.5 size-4 accent-[#18252b]" />
          <span>Member agreed to get fee reminders and receipts on WhatsApp</span>
        </label>
        <p className="rounded-[10px] bg-chalk px-3 py-2 text-sm text-ink-2">
          First renewal on {fmtDate(addMonths(start, plan.months), { day: "numeric", month: "long" })}, then the same day every {plan.months === 1 ? "month" : `${plan.months} months`}.
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="dark"
            disabled={!name.trim() || !norm}
            onClick={() =>
              onAdd({ name: name.trim(), phone: norm!, gender: "M", planId, joinDate: start, renewalDate: addMonths(start, plan.months), optIn, lang })
            }
          >
            Add member
          </Button>
        </div>
      </div>
    </Modal>
  );
}
