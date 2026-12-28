"use client";
import { Ban, DoorOpen, MessageCircle, Search, UserPlus } from "lucide-react";
import { MemberDrawer } from "@/components/gym";
import { MemberFormModal } from "@/components/member-form";
import { ReminderModal } from "@/components/messages";
import { RecordPaymentModal } from "@/components/payments";
import { usePhone } from "@/components/phone/use-phone";
import { Avatar, Button, cx, Empty, inputCls, PageHead, Panel, StatusBadge, Tabs } from "@/components/ui";
import { displayPhone, fmtDate, pkr, relDay, timeAgo } from "@/lib/format";
import { comingLess, everyMonths } from "@/lib/members";
import { MembersPhone } from "./phone";
import { useMembers, type Filter, type MembersList } from "./use-members";

export default function MembersPage() {
  const list = useMembers();
  return (
    <>
      {usePhone() ? <MembersPhone list={list} /> : <MembersWide list={list} />}
      <MemberDrawer memberId={list.drawer} onClose={() => list.setDrawer(null)} />
      {list.remind && <ReminderModal open onClose={() => { list.setRemind(false); list.clear(); }} memberIds={list.chosen} />}
      {list.adding && <MemberFormModal onClose={() => list.setAdding(false)} onOpenExisting={list.setDrawer} onSaved={(m, takePayment) => { list.setDrawer(m.id); if (takePayment) list.setPay(m.id); }} />}
      {list.pay && <RecordPaymentModal open onClose={() => list.setPay(null)} memberId={list.pay} />}
    </>
  );
}

function MembersWide({ list }: { list: MembersList }) {
  const { trainer, today, desk, canWrite, plans, groups, current, source, failed, rows, shown, q, filter, plan, canSelect, selected, toggle, chosen, nothing } = list;
  return (
    <>
      <PageHead
        title={trainer ? "My clients" : "Members"}
        sub={!current ? "Loading…" : trainer ? `${groups.all.length} ${groups.all.length === 1 ? "member trains" : "members train"} with you.` : `${groups.all.length} on the books. Fee dates follow each member's own day.`}
        action={desk && <Button variant="dark" disabled={!canWrite} onClick={() => list.setAdding(true)}><UserPlus size={16} /> Add member</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input className={cx(inputCls, "pl-9")} placeholder={trainer ? "Search name or number" : "Search name, phone or number"} value={q} onChange={(e) => list.setQ(e.target.value)} aria-label="Search members" />
        </div>
        {!trainer && (
          <select className={cx(inputCls, "w-auto! max-w-full")} value={plan} onChange={(e) => list.setPlan(e.target.value)} aria-label="Filter by plan">
            <option value="all">All plans</option>
            {plans?.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? "" : " (retired)"}</option>)}
          </select>
        )}
      </div>
      {!trainer && (
        <div className="mb-4 overflow-x-auto">
          <Tabs<Filter> value={filter} onChange={list.setFilter} items={[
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
          <button className="text-white/70 hover:text-white" onClick={list.clear}>Clear</button>
          <Button size="sm" variant="primary" onClick={() => list.setRemind(true)}><MessageCircle size={15} /> Send reminder</Button>
        </div>
      )}

      <Panel className="overflow-hidden">
        {!source ? (failed ? <Empty title="Members couldn't be loaded" body={failed.message} action={<Button onClick={() => list.reload()}>Try again</Button>} /> : <p className="py-12 text-center text-sm text-ink-3">Loading…</p>)
          : rows.length === 0 ? (
            <Empty title={nothing.title} body={nothing.body} action={nothing.offer === "left" ? <Button onClick={() => list.setFilter("left")}>Search people who left</Button> : nothing.offer === "add" ? <Button variant="dark" disabled={!canWrite} onClick={() => list.setAdding(true)}>Add member</Button> : undefined} />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className={cx("w-full text-sm", trainer ? "md:min-w-[560px]" : "md:min-w-[820px]")}>
                  <thead className="border-b border-line bg-chalk/60 text-left text-xs text-ink-3">
                    <tr>
                      {canSelect && <th className="w-10 px-4 py-3"><input type="checkbox" aria-label={`Select all ${rows.length}`} checked={list.allSelected} onChange={list.selectAll} className="size-4 accent-[#18252b]" /></th>}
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
                      <tr key={m.id} className="cursor-pointer hover:bg-chalk/60" onClick={() => list.setDrawer(m.id)}>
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
                  <Button size="sm" onClick={list.showMore}>Show more</Button>
                </div>
              )}
            </>
          )}
      </Panel>
    </>
  );
}
