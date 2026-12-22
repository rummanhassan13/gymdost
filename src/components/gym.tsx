"use client";
/** Stand-in until the "people" part is merged: same names and props. Keep the owner's version. */
import { useState } from "react";
import { useApi } from "@/lib/api";
import type { Member } from "@/lib/types";
import { Drawer, inputCls } from "./ui";

export function MemberLine({ member }: { member: Member }) {
  return <span className="text-sm">{member.name} · {member.code}</span>;
}
export function MemberDrawer({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  return <Drawer open={!!memberId} onClose={onClose} title="Member"><p className="p-5 text-sm">{memberId}</p></Drawer>;
}
export function MemberPicker({ onPick, autoFocus }: { onPick: (m: Member) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const { data } = useApi<Member[]>("/api/members");
  const found = q.length < 2 ? [] : (data ?? []).filter((m) => m.name.toLowerCase().includes(q.toLowerCase()) || String(m.code) === q).slice(0, 6);
  return (
    <div>
      <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} aria-label="Find a member" placeholder="Name, phone or number" />
      <ul>{found.map((m) => <li key={m.id}><button className="w-full px-3 py-2 text-left" onClick={() => onPick(m)}><MemberLine member={m} /></button></li>)}</ul>
    </div>
  );
}
