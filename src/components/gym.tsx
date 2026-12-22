"use client";
/* STUB for the inbox branch. The "people" branch owns this file: keep theirs when merging. */
import { useState } from "react";
import { useApi } from "@/lib/api";
import type { Member } from "@/lib/types";
import { Field, inputCls } from "./ui";

export function MemberPicker({ onPick, autoFocus }: { onPick: (m: Member) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const { data } = useApi<Member[]>("/api/members");
  const s = q.trim().toLowerCase();
  const list = s.length < 2 ? [] : (data ?? []).filter((m) => m.name.toLowerCase().includes(s) || String(m.code) === s || m.phone?.includes(s.replace(/^0/, ""))).slice(0, 8);
  return (
    <div>
      <Field label="Search members"><input className={inputCls} value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone or number" /></Field>
      <ul className="mt-2 divide-y divide-line">{list.map((m) => <li key={m.id}><button className="w-full py-2.5 text-left text-sm hover:bg-chalk" onClick={() => onPick(m)}>{m.name} · {m.code}</button></li>)}</ul>
    </div>
  );
}
