"use client";
// Placeholder so this branch runs by itself. The members part owns this file.
import { useState } from "react";
import { useApi } from "@/lib/api";
import type { Member } from "@/lib/types";
import { Drawer, Field, inputCls, StatusBadge } from "./ui";

export function MemberLine({ member }: { member: Member }) {
  return <span className="flex items-center justify-between gap-3">{member.name} <StatusBadge status={member.status} /></span>;
}
export function MemberPicker({ onPick, autoFocus }: { onPick: (m: Member) => void; autoFocus?: boolean }) {
  const { data } = useApi<Member[]>("/api/members");
  const [q, setQ] = useState("");
  const found = q.length < 2 ? [] : (data ?? []).filter((m) => m.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
  return (
    <div>
      <Field label="Member"><input className={inputCls} value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} /></Field>
      {found.map((m) => <button key={m.id} type="button" className="block w-full px-3 py-2 text-left text-sm" onClick={() => onPick(m)}><MemberLine member={m} /></button>)}
    </div>
  );
}
export function MemberDrawer({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  return <Drawer open={!!memberId} onClose={onClose} title="Member"><p className="p-5 text-sm">{memberId}</p></Drawer>;
}
