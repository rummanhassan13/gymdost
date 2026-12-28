"use client";
import { useState } from "react";
import { act, api, useApi } from "@/lib/api";

/* What My account can do, for its screen on a computer and the one in the phone app. */

export interface Device { id: string; ip: string | null; userAgent: string | null; app: boolean; createdAt: string; lastSeenAt: string; current: boolean }

/** What it is and what was used on it, in plain words: "Android phone", "Chrome". */
export function describeDevice({ userAgent, app }: Pick<Device, "userAgent" | "app">) {
  const ua = userAgent ?? "";
  // An iPad says it is a Mac. The app only counts as the app on something with a touch screen, so there it is an iPad.
  const what = /iPhone|iPod/.test(ua) ? "iPhone" : /iPad/.test(ua) || (app && /Macintosh/.test(ua)) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet")
    : /Windows/.test(ua) ? "Windows computer" : /Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux computer" : "Unknown device";
  const how = app ? "Nafaro app" : /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  return { what, how, name: `${how} on ${what === "Unknown device" ? "an unknown device" : what}` };
}

export function useDevices() {
  const { data: devices, error, reload } = useApi<Device[]>("/api/account/sessions");
  return {
    devices, error, reload,
    signOutOne: (d: Device) => act(() => api.del(`/api/account/sessions/${d.id}`), { title: `Signed out: ${describeDevice(d).name}` }),
    signOutOthers: () => act(() => api.del("/api/account/sessions"), { title: "Other devices signed out" }),
  };
}

export function useChangePassword() {
  const [current, setCurrent] = useState(""), [next, setNext] = useState(""), [busy, setBusy] = useState(false);
  return {
    current, setCurrent, next, setNext, busy, ready: !!current && next.length >= 8 && !busy,
    /** True when it worked. */
    save: async () => {
      setBusy(true);
      const ok = !!(await act(() => api.post("/api/account/password", { current, next }), { title: "Password changed", body: "Your other devices are signed out." }));
      setBusy(false);
      if (ok) { setCurrent(""); setNext(""); }
      return ok;
    },
  };
}
