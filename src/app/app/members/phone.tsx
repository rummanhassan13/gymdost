"use client";
import { Check, ListChecks, MessageCircle, SlidersHorizontal, UserPlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppHeader, BarButton, Chips, Group, Nothing, SearchBar, Waiting } from "@/components/phone/kit";
import { MemberRow } from "@/components/phone/MemberRow";
import { useCloseOnBack } from "@/components/phone/use-phone";
import { Button, cx, Modal } from "@/components/ui";
import { pkr } from "@/lib/format";
import { everyMonths } from "@/lib/members";
import type { Filter, MembersList } from "./use-members";

/** The dark bar at the top, with the phone's own bar above it. */
const UNDER_BAR = "calc(56px + env(safe-area-inset-top))";

export function MembersPhone({ list }: { list: MembersList }) {
  const { trainer, today, desk, canWrite, plans, groups, current, source, failed, rows, shown, q, filter, plan, canSelect, selected, toggle, chosen, nothing } = list;
  const [filtering, setFiltering] = useState(false);
  const picking = list.selecting && canSelect;
  const top = useRef<HTMLDivElement>(null);
  useCloseOnBack(list.clear, picking && !list.remind && !filtering);
  // A new search or filter starts at the top of its answer, not somewhere in the middle
  useEffect(() => { const t = top.current; if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView?.({ block: "start" }); }, [q, filter, plan]);
  const planName = plan === "all" ? null : plans?.find((p) => p.id === plan)?.name;
  const n = groups.all.length;

  return (
    <>
      <AppHeader title={trainer ? "My clients" : "Members"}
        sub={!current ? undefined : trainer ? `${n} ${n === 1 ? "member trains" : "members train"} with you.` : `${n} on the books.`}
        action={desk && (
          <>
            {canSelect && rows.length > 0 && <BarButton label={picking ? "Stop choosing" : "Choose several"} aria-pressed={picking} onClick={() => (picking ? list.clear() : list.setSelecting(true))}>{picking ? <X size={23} /> : <ListChecks size={23} />}</BarButton>}
            <BarButton label="Add member" disabled={!canWrite} onClick={() => list.setAdding(true)}><UserPlus size={23} /></BarButton>
          </>
        )} />

      <div className="sticky z-10 -mx-4 bg-chalk px-4 pb-3 pt-2" style={{ top: UNDER_BAR }}>
        <div className="flex gap-2 [&>:first-child]:min-w-0 [&>:first-child]:flex-1 [&_div]:mb-0">
          <div><SearchBar label="Search members" placeholder={trainer ? "Name or number" : "Name, phone or number"} value={q} onChange={list.setQ} /></div>
          {!trainer && (
            <button type="button" aria-label={planName ? `Filter by plan, now ${planName}` : "Filter by plan"} aria-haspopup="dialog" onClick={() => setFiltering(true)}
              className={cx("relative flex size-12 shrink-0 items-center justify-center rounded-[14px] transition-colors", planName ? "bg-iron text-white" : "border border-edge bg-paper text-ink")}>
              <SlidersHorizontal size={20} aria-hidden />
              {planName && <span aria-hidden className="absolute right-2.5 top-2.5 size-2 rounded-full bg-marigold" />}
            </button>
          )}
        </div>
      </div>
      <div ref={top} style={{ scrollMarginTop: `calc(124px + env(safe-area-inset-top))` }} />
      {!trainer && (
        <Chips<Filter> label="Which members" value={filter} onChange={list.setFilter} items={[
          { value: "all", label: "All", count: current && n },
          { value: "due", label: "Due this week", count: current && groups.due.length },
          { value: "overdue", label: "Overdue", count: current && groups.overdue.length },
          { value: "risk", label: "Coming less", count: current && groups.risk.length },
          { value: "frozen", label: "Frozen", count: current && groups.frozen.length },
          { value: "lapsed", label: "Lapsed", count: current && groups.lapsed.length },
          { value: "left", label: "Left" },
        ]} />
      )}
      {planName && (
        <button type="button" onClick={() => list.setPlan("all")} className="-mt-1 mb-3 flex min-h-11 max-w-full items-center gap-2 px-1 text-[14px] text-ink-2">
          <span className="truncate">Only <span className="font-medium text-ink">{planName}</span></span><X size={16} aria-hidden /><span className="sr-only">Show all plans</span>
        </button>
      )}
      {picking && rows.length > 0 && (
        <button type="button" onClick={list.selectAll} className="-mt-1 mb-2 flex min-h-11 items-center px-1 text-[15px] font-medium underline underline-offset-4">{list.allSelected ? "Choose nobody" : `Choose all ${rows.length}`}</button>
      )}

      {!source ? (failed ? <Nothing title="Members couldn't be loaded" body={failed.message} action={<Button onClick={() => list.reload()}>Try again</Button>} /> : <Waiting rows={8} />)
        : rows.length === 0 ? (
          <Nothing title={nothing.title} body={nothing.body} action={
            nothing.offer === "left" ? <Button onClick={() => list.setFilter("left")}>Search people who left</Button>
            : nothing.offer === "add" ? <Button variant="dark" disabled={!canWrite} onClick={() => list.setAdding(true)}>Add member</Button> : undefined} />
        ) : (
          <>
            <Group>
              {rows.slice(0, shown).map((m) => <MemberRow key={m.id} member={m} today={today} say={/\d/.test(q) || filter === "left" ? "number" : filter === "risk" ? "visits" : "fee"} onTap={picking ? toggle : list.setDrawer} picked={picking ? selected.has(m.id) : undefined} />)}
            </Group>
            {rows.length > shown && <More key={shown} shown={shown} of={rows.length} onMore={list.showMore} />}
          </>
        )}

      {picking && (
        <>
          <div aria-hidden className="h-[76px]" />
          <div role="region" aria-label="Chosen members" className="anim-rise fixed inset-x-3 z-20 mx-auto flex max-w-[560px] items-center gap-3 rounded-[18px] bg-iron py-2.5 pl-5 pr-2.5 text-white shadow-[0_10px_28px_-8px_rgba(24,37,43,.55)]" style={{ bottom: "calc(94px + env(safe-area-inset-bottom))" }}>
            <span className="num min-w-0 flex-1 text-[15px] font-medium" role="status">{chosen.length ? `${chosen.length} chosen` : "Tap the people to remind"}</span>
            <Button variant="primary" className="px-4!" disabled={!chosen.length} onClick={() => list.setRemind(true)}><MessageCircle size={18} aria-hidden /> Send reminder</Button>
          </div>
        </>
      )}
      {filtering && (
        <Modal open title="Which plan?" onClose={() => setFiltering(false)}>
          <div role="radiogroup" aria-label="Plan" className="-mx-5 divide-y divide-line">
            {[{ id: "all", name: "All plans", sub: undefined as string | undefined }, ...(plans ?? []).map((p) => ({ id: p.id, name: `${p.name}${p.active ? "" : " (retired)"}`, sub: `${pkr(p.price)} every ${everyMonths(p.months)}` }))].map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={plan === p.id} onClick={() => { list.setPlan(p.id); setFiltering(false); }} className="flex min-h-[60px] w-full items-center gap-3 px-5 py-2 text-left active:bg-chalk">
                <span className="min-w-0 flex-1"><span className={cx("block truncate text-[16px]", plan === p.id ? "font-semibold" : "font-medium")}>{p.name}</span>{p.sub && <span className="block text-[14px] text-ink-3">{p.sub}</span>}</span>
                {plan === p.id && <Check size={20} aria-hidden className="shrink-0" />}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

/** Loads the next part by itself just before you get there. The button is for when that doesn't happen. */
function More({ shown, of, onMore }: { shown: number; of: number; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null), more = useRef(onMore);
  useEffect(() => { more.current = onMore; });
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) more.current(); }, { rootMargin: "900px 0px" });
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={ref} className="pb-4 text-center">
      <p className="mb-2 text-[14px] text-ink-3">Showing {shown} of {of}</p>
      <Button onClick={onMore}>Show more</Button>
    </div>
  );
}
