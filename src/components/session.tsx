"use client";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { api, refresh, useApi } from "@/lib/api";
import { setDisplayZone } from "@/lib/format";
import { cover, hasLeft, leave, uncover } from "@/lib/leave";
import { can as canDo, type CAN, type Gym, type Me } from "@/lib/types";

const inApp = () => typeof location !== "undefined" && /^\/app(\/|$)/.test(location.pathname);
const Ctx = createContext<Me | null>(null);

/**
 * Browsers keep the page you leave in memory and show it again, as it was, when you press Back. After signing out that would be
 * the gym's screen. So such a page stays covered until the server has said that this person is still signed in.
 */
function useCheckOnReturn(initial: Me) {
  useEffect(() => {
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      cover();
      if (hasLeft()) return location.replace("/login");
      api.get<Me>("/api/me").then((me) => { if (me.user.id !== initial.user.id || me.gym?.id !== initial.gym?.id) return leave("/app"); uncover(); void refresh(); }, () => { if (!hasLeft()) location.reload(); }); // a 401 has already gone to the sign-in page
    };
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, [initial]);
}

export function SessionProvider({ initial, children }: { initial: Me; children: ReactNode }) {
  const { data } = useApi<Me>("/api/me", { fallbackData: initial, refreshInterval: 60_000 });
  const me = data ?? initial;
  if (me.gym) setDisplayZone(me.gym.timezone);
  useCheckOnReturn(initial);
  // Access to this gym was switched off, or another window on this device signed in as someone else or changed gym: what is on screen isn't theirs to see any more.
  const lost = !!initial.gym && !me.gym && inApp(), other = me.user.id !== initial.user.id || (!!initial.gym && !!me.gym && me.gym.id !== initial.gym.id && inApp());
  useEffect(() => { if (lost) leave(me.user.isPlatformAdmin ? "/admin" : "/no-gym"); else if (other) leave("/app"); }, [lost, other, me.user.isPlatformAdmin]);
  if (lost || other) return null;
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
