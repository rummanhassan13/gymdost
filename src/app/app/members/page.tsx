"use client";
import { Ban, DoorOpen, MessageCircle, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { MemberFormModal } from "@/components/member-form";
import { ReminderModal } from "@/components/messages";
import { RecordPaymentModal } from "@/components/payments";
import { useCan, useCanWrite, useMe, useToday } from "@/components/session";
import { Avatar, Button, cx, Empty, inputCls, PageHead, Panel, StatusBadge, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";
import { displayPhone, fmtDate, pkr, relDay, timeAgo } from "@/lib/format";
import { comingLess, everyMonths, matchesMember } from "@/lib/members";
import type { Member, Plan } from "@/lib/types";

type Filter = "all" | "due" | "overdue" | "frozen" | "lapsed" | "risk" | "left";
const PAGE = 100;

export default function MembersPage() {
  const trainer = useMe().role === "trainer";
  const today = useToday();
  const desk = useCan("members");
  const canWrite = useCanWrite();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [plan, setPlan] = useState("all");
  const [drawer, setDrawer] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remind, setRemind] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pay, setPay] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const left = filter === "left";
  const { data: current, error, reload } = useApi<Member[]>("/api/members");
  // People who left are only fetched when someone looks for them.
  const { data: everyone, error: leftError } = useApi<Member[]>(left ? "/api/members?archived=1" : null);
  const { data: plans } = useApi<Plan[]>(trainer ? null : "/api/plans");

  const groups = useMemo(() => {
    const all = current ?? [];
    return {
      all,
      due: all.filter((m) => m.status === "due_today" || m.status === "due_soon"),
      overdue: all.filter((m) => m.status === "overdue"),
      frozen: all.filter((m) => m.status === "frozen"),
      lapsed: all.filter((m) => m.status === "lapsed"),
      risk: all.filter((m) => comingLess(m, today)),
    };
  }, [current, today]);
  const source = left ? everyone?.filter((m) => m.status === "archived") : current && groups[filter as keyof typeof groups];
  const failed = left ? leftError : error;

  const rows = useMemo(() => (source ?? [])
    .filter((m) => matchesMember(m, q) && (plan === "all" || m.planId === plan))
    // Soonest fee first; lapsed members at the bottom so the list starts with people who still train here
    .sort((a, b) => trainer ? a.name.localeCompare(b.name) : Number(a.status === "lapsed") - Number(b.status === "lapsed") || a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name)),
    [source, q, plan, trainer]);
  const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShown(PAGE); };

  const canSelect = desk && canWrite && !left;
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const allSel = rows.length > 0 && rows.every((m) => selected.has(m.id));
  const chosen = groups.all.filter((m) => selected.has(m.id)).map((m) => m.id); // drops anyone who has left meanwhile

  return (
    <>
      <PageHead
        title={trainer ? "My clients" : "Members"}
        sub={!current ? "Loading…" : trainer ? `${groups.all.length} ${groups.all.length === 1 ? "member trains" : "members train"} with you.` : `${groups.all.length} on the books. Fee dates follow each member's own day.`}
        action={desk && <Button variant="dark" disabled={!canWrite} onClick={() => setAdding(true)}><UserPlus size={16} /> Add member</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className={cx(inputCls, "pl-9")} placeholder={trainer ? "Search name or number" : "Search name, phone or number"} value={q} onChange={(e) => pick(setQ)(e.target.value)} aria-label="Search members" />
        </div>
        {!trainer && (
          <select className={cx(inputCls, "w-auto! max-w-full")} value={plan} onChange={(e) => pick(setPlan)(e.target.value)} aria-label="Filter by plan">
            <option value="all">All plans</option>
            {plans?.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? "" : " (retired)"}</option>)}
          </select>
        )}
      </div>
      {!trainer && (
        <div className="mb-4 overflow-x-auto">
          <Tabs<Filter> value={filter} onChange={pick(setFilter)} items={[
            { value: "all", label: `All ${groups.all.length}` },
            { value: "due", label: `Due this week ${groups.due.length}` },
            { value: "overdue", label: `Overdue ${groups.overdue.length}` },
            { value: "risk", label: `Coming less ${groups.risk.length}` },
            { value: "frozen", label: `Frozen ${groups.frozen.length}` },
            { value: "lapsed", label: `Lapsed ${groups.lapsed.length}` },
            { value: "left", label: "Left" },
          ]} />
        </div>
      )}

      {canSelect && chosen.length > 0 && (
        <div className="anim-rise mb-3 flex items-center gap-3 rounded-[12px] bg-iron px-4 py-2.5 text-sm text-white">
          <span className="flex-1">{chosen.length} selected</span>
          <button className="text-white/70 hover:text-white" onClick={() => setSelected(new Set())}>Clear</button>
          <Button size="sm" variant="primary" onClick={() => setRemind(true)}><MessageCircle size={15} /> Send reminder</Button>
        </div>
      )}

      <Panel className="overflow-hidden">
        {!source ? (failed ? <Empty title="Members couldn't be loaded" body={failed.message} action={<Button onClick={() => reload()}>Try again</Button>} /> : <p className="py-12 text-center text-sm text-ink-3">Loading…</p>)
          : rows.length === 0 ? (
            q || plan !== "all" ? <Empty title="No members match" body={left ? "Try a different search." : "Try a different search or filter."} action={!left && !trainer && q ? <Button onClick={() => pick(setFilter)("left")}>Search people who left</Button> : undefined} />
              : trainer ? <Empty title="No clients yet" body="When the front desk makes you someone's trainer, they show up here." />
              : left ? <Empty title="Nobody has left" body="Members you mark as left are kept here, with their history." />
              : filter !== "all" ? <Empty title="Nobody here" body="No members are in this group right now." />
              : <Empty title="No members yet" body="Add your first member, or bring in your whole list from a spreadsheet under Import members." action={desk && <Button variant="dark" disabled={!canWrite} onClick={() => setAdding(true)}>Add member</Button>} />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className={cx("w-full text-sm", trainer ? "md:min-w-[560px]" : "md:min-w-[820px]")}>
                  <thead className="border-b border-line bg-chalk/60 text-left text-xs text-ink-3">
                    <tr>
                      {canSelect && <th className="w-10 px-4 py-3"><input type="checkbox" aria-label={`Select all ${rows.length}`} checked={allSel} onChange={() => setSelected(allSel ? new Set() : new Set(rows.map((m) => m.id)))} className="size-4 accent-[#18252b]" /></th>}
                      <th className={cx("py-3 font-medium", canSelect ? "px-2" : "px-4")}>Member</th>
                      <th className="hidden px-2 py-3 font-medium md:table-cell">Plan</th>
                      {!trainer && <th className="px-2 py-3 font-medium">Fee due</th>}
                      <th className="px-2 py-3 font-medium">Status</th>
                      <th className="hidden px-2 py-3 text-right font-medium md:table-cell">Visits (30d)</th>
                      {trainer && <th className="px-2 py-3 font-medium">Last visit</th>}
                      <th className="hidden px-4 py-3 font-medium md:table-cell">Door</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.slice(0, shown).map((m) => (
                      <tr key={m.id} className="cursor-pointer hover:bg-chalk/60" onClick={() => setDrawer(m.id)}>
                        {canSelect && <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${m.name}`} checked={selected.has(m.id)} onChange={() => toggle(m.id)} className="size-4 accent-[#18252b]" /></td>}
                        <td className={cx("py-2.5", canSelect ? "px-2" : "px-4")}>
                          <button type="button" className="flex items-center gap-3 text-left">
                            <span className="hidden sm:block"><Avatar name={m.name} size={32} /></span>
                            <span>
                              <span className="block font-medium">{m.name}</span>
                              <span className="block text-xs text-ink-3">{trainer ? "" : `${displayPhone(m.phone)} · `}Number {m.code}</span>
                            </span>
                          </button>
                        </td>
                        <td className="hidden px-2 py-2.5 md:table-cell"><p>{m.planName}</p>{!trainer && <p className="text-xs text-ink-3">{pkr(m.price)} / {everyMonths(m.planMonths)}{m.customPrice != null && " · special"}</p>}</td>
                        {!trainer && <td className="px-2 py-2.5"><p>{fmtDate(m.dueDate)}</p><p className="text-xs text-ink-3">{relDay(m.dueDate, today)}{m.credit > 0 && ` · ${pkr(m.credit)} paid`}</p></td>}
                        <td className="px-2 py-2.5"><StatusBadge status={m.status} /></td>
                        <td className={cx("hidden px-2 py-2.5 text-right md:table-cell", comingLess(m, today) && "font-medium text-due")}>{m.visits30}</td>
                        {trainer && <td className="px-2 py-2.5 text-ink-2">{m.lastVisit ? timeAgo(m.lastVisit) : "—"}</td>}
                        <td className="hidden px-4 py-2.5 md:table-cell">{m.access ? <span className="inline-flex items-center gap-1 text-paid"><DoorOpen size={14} /> On</span> : <span className="inline-flex items-center gap-1 text-overdue"><Ban size={14} /> Paused</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > shown && (
                <div className="flex flex-wrap items-center justify-center gap-3 border-t border-line px-4 py-3 text-sm text-ink-3">
                  Showing {shown} of {rows.length}
                  <Button size="sm" onClick={() => setShown(shown + PAGE * 2)}>Show more</Button>
                </div>
              )}
            </>
          )}
      </Panel>

      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      {remind && <ReminderModal open onClose={() => { setRemind(false); setSelected(new Set()); }} memberIds={chosen} />}
      {adding && <MemberFormModal onClose={() => setAdding(false)} onOpenExisting={setDrawer} onSaved={(m, takePayment) => { setDrawer(m.id); if (takePayment) setPay(m.id); }} />}
      {pay && <RecordPaymentModal open onClose={() => setPay(null)} memberId={pay} />}
    </>
  );
}
