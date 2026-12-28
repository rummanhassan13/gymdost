"use client";
import { ChevronsUpDown } from "lucide-react";
import { act, api } from "@/lib/api";
import { useMe } from "../session";
import { IconTile } from "./kit";

/** For people who work in more than one gym. Shows nothing for everyone else. */
export function ChangeGymRow() {
  const me = useMe(), gym = me.gym!;
  if (me.gyms.length < 2 || me.role === "support") return null;
  return (
    <label className="relative flex min-h-[64px] items-center gap-3 px-4 active:bg-chalk">
      <IconTile><ChevronsUpDown size={20} /></IconTile>
      <span className="min-w-0 flex-1"><span className="block text-[16px] font-medium">Change gym</span><span className="block truncate text-[14px] text-ink-3">{gym.name}</span></span>
      <select aria-label="Gym" className="absolute inset-0 size-full cursor-pointer text-base opacity-0" value={gym.id} onChange={async (e) => { if (await act(() => api.post("/api/account/gym", { gymId: e.target.value }))) location.href = "/app"; }}>
        {me.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  );
}
