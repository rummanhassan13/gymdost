"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useApi } from "@/lib/api";
import { setDisplayZone } from "@/lib/format";
import { can as canDo, type CAN, type Gym, type Me } from "@/lib/types";

const Ctx = createContext<Me | null>(null);

export function SessionProvider({ initial, children }: { initial: Me; children: ReactNode }) {
  const { data } = useApi<Me>("/api/me", { fallbackData: initial, refreshInterval: 60_000 });
  const me = data ?? initial;
  if (me.gym) setDisplayZone(me.gym.timezone);
  return <Ctx.Provider value={me}>{children}</Ctx.Provider>;
}
export function useMe(): Me {
  const me = useContext(Ctx);
  if (!me) throw new Error("useMe is only for screens inside /app");
  return me;
}
/** The gym on screen. Screens under /app always have one. */
export const useGym = (): Gym => useMe().gym!;
/** Today's date in the gym's time zone. */
export const useToday = () => useMe().today;
export const useCan = (what: keyof typeof CAN) => { const me = useMe(); return canDo(me.role, what); };
/** False during support visits and when the gym's plan has ended: hide or disable anything that changes data. */
/** Both at once: the role allows it, and the gym can be changed right now. */
export const useCanDo = (what: keyof typeof CAN) => { const can = useCan(what), write = useCanWrite(); return can && write; };
export const useCanWrite = () => { const me = useMe(); return me.role !== "support" && !me.locked; };
