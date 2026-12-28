"use client";
import { Ban, Check, DoorOpen, UserRound, Wallet } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "@/lib/api";
import { fmtTime } from "@/lib/format";
import { matchesMember } from "@/lib/members";
import type { Member } from "@/lib/types";
import { useDeskCheckIn, type DeskAnswer } from "../check-in";
import { useCanDo, useToday } from "../session";
import { Button, cx, Modal } from "../ui";
import { SearchBar, Waiting } from "./kit";
import { MemberRow } from "./MemberRow";

/** Search, one tap, and a big yes or no. The search stays, so the next person can step up at once. */
export function CheckInSheet({ onClose, onOpen, onPay }: { onClose: () => void; onOpen: (memberId: string) => void; onPay: (memberId: string) => void }) {
  const { data, error } = useApi<Member[]>("/api/members");
  const today = useToday();
  const { last, checkIn, letIn, busy } = useDeskCheckIn();
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null), inFlight = useRef(false);
  const field = () => box.current?.querySelector("input");
  useEffect(() => { field()?.focus({ preventScroll: true }); }, []);
  const found = q.trim().length < 2 ? [] : (data ?? []).filter((m) => m.status !== "archived" && matchesMember(m, q));

  const tap = useCallback(async (id: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    const r = await checkIn(id);
    inFlight.current = false;
    if (!r) return;
    setQ("");
    // Come in: on to the next. Not today: put the keyboard away, there is something to read and press.
    if (r.ok) field()?.focus({ preventScroll: true }); else field()?.blur();
  }, [checkIn]);

  return (
    <Modal open title="Check someone in" onClose={onClose}>
      <div className="min-h-[44dvh]">
        <div ref={box} className="sticky top-0 z-10 -mx-5 bg-paper px-5 pb-1">
          <SearchBar label="Search members" placeholder="Name, phone or number" value={q} onChange={setQ} onEnter={() => { if (found.length === 1) void tap(found[0].id); else field()?.blur(); }} />
        </div>
        {q.trim() ? (
          <>
            {error && !data && <p className="py-4 text-[15px] text-overdue" role="alert">{error.message}</p>}
            {!data && !error && <Waiting rows={3} />}
            {data && q.trim().length < 2 && <p className="py-4 text-[15px] text-ink-3">Type one more letter or number.</p>}
            {data && q.trim().length >= 2 && !found.length && <p className="py-4 text-[15px] text-ink-3" role="status">Nobody matches.</p>}
            {found.length > 0 && (
              <div aria-busy={busy} className={cx("-mx-5 divide-y divide-line", busy && "pointer-events-none opacity-60")}>
                {found.slice(0, 20).map((m) => <MemberRow key={m.id} member={m} today={today} onTap={tap} say="number" />)}
                {found.length > 20 && <p className="px-5 py-3 text-[14px] text-ink-3">{found.length - 20} more. Type more of the name.</p>}
              </div>
            )}
          </>
        ) : last ? <Answer key={last.at + last.id + last.ok} a={last} busy={busy} onLetIn={() => void letIn(last)} onOpen={() => onOpen(last.id)} onPay={() => onPay(last.id)} />
          : <p className="py-4 text-[15px] leading-snug text-ink-3">For someone without their phone, or when the machine is off. Tap their name and you see if they may come in.</p>}
      </div>
    </Modal>
  );
}

function Answer({ a, busy, onLetIn, onOpen, onPay }: { a: DeskAnswer; busy: boolean; onLetIn: () => void; onOpen: () => void; onPay: () => void }) {
  const canPay = useCanDo("payments"), canOpen = useCanDo("override");
  return (
    <div className="anim-pop">
      <div role="status" className={cx("rounded-[20px] px-5 pb-6 pt-5 text-white", a.ok ? "bg-paid" : "bg-overdue")}>
        <span aria-hidden className={cx("flex size-14 items-center justify-center rounded-full bg-white", a.ok ? "text-paid" : "text-overdue")}>{a.ok ? <Check size={32} strokeWidth={3.2} /> : <Ban size={30} strokeWidth={2.6} />}</span>
        <p className="mt-4 font-display text-[40px] font-extrabold leading-none tracking-[-0.03em]">{a.ok ? "Come in" : "Not today"}</p>
        <p className="mt-2.5 break-words text-[19px] font-semibold leading-tight">{a.name}</p>
        <p className="mt-1 text-[15px] leading-snug text-white/90">{fmtTime(a.at)}{a.repeat && ", already noted for this visit"}{a.reason && <span className="block">{a.reason}</span>}</p>
      </div>
      {!a.ok && (
        <div className="mt-3 grid gap-2">
          {canPay && <Button variant="dark" disabled={busy} onClick={onPay}><Wallet size={19} aria-hidden /> Take payment</Button>}
          {canOpen && <Button disabled={busy} onClick={onLetIn}><DoorOpen size={19} aria-hidden /> Let in for 24 hours</Button>}
          <Button variant={canOpen ? "ghost" : "outline"} disabled={busy} onClick={onOpen}><UserRound size={19} aria-hidden /> Open member</Button>
        </div>
      )}
    </div>
  );
}
