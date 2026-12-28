"use client";
import { useState } from "react";
import { Avatar, cx } from "@/components/ui";
import { useApi } from "@/lib/api";
import { displayPhone, pkr, relDay } from "@/lib/format";
import { feeDue, matchesMember } from "@/lib/members";
import type { Member } from "@/lib/types";
import { useToday } from "../session";
import { Row, SearchBar, Waiting } from "./kit";

const NOW = ["overdue", "due_today", "due_soon"];

/** Who is it? Search by name, phone or number. Before anything is typed it offers the people whose fee is due, since they are the ones who pay. */
export function MemberPick({ onPick }: { onPick: (m: Member) => void }) {
  const { data, error } = useApi<Member[]>("/api/members");
  const today = useToday();
  const [q, setQ] = useState("");
  const typed = q.trim().length > 0;
  const people = (data ?? []).filter((m) => m.status !== "archived");
  const found = typed ? people.filter((m) => matchesMember(m, q)) : people.filter((m) => NOW.includes(m.status) && feeDue(m) > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name));
  const most = typed ? 20 : 12;
  return (
    <div className="min-h-[46dvh]">
      <SearchBar value={q} onChange={setQ} label="Search members" placeholder="Name, phone or number" />
      {error && !data ? <p className="py-3 text-[15px] text-overdue" role="alert">{error.message}</p>
        : !data ? <Waiting rows={5} />
        : (
          <>
            {(!typed && found.length > 0) && <h3 className="mt-4 text-[15px] font-bold">Fee due</h3>}
            {typed && !found.length && <p className="py-3 text-[15px] text-ink-3" role="status">Nobody matches.</p>}
            {!typed && !found.length && <p className="py-3 text-[15px] text-ink-3">Search for the member.</p>}
            <div className="-mx-4 divide-y divide-line">
              {found.slice(0, most).map((m) => (
                <Row key={m.id} onClick={() => onPick(m)} chevron={false} lead={<Avatar name={m.name} size={40} />} title={m.name}
                  sub={typed ? `${m.phone === undefined ? "" : `${displayPhone(m.phone)} · `}Number ${m.code}` : <span className={cx(m.status === "overdue" && "text-overdue")}>{m.status === "overdue" ? "Was due" : "Due"} {relDay(m.dueDate, today)}</span>}
                  trail={feeDue(m) > 0 && NOW.includes(m.status) ? <span className="font-semibold">{pkr(feeDue(m))}</span> : undefined} />
              ))}
            </div>
            {found.length > most && <p className="py-3 text-[14px] text-ink-3">{found.length - most} more. {typed ? "Type more of the name." : "Search to find them."}</p>}
          </>
        )}
    </div>
  );
}
