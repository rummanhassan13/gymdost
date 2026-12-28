"use client";
import { UserPlus, Wallet } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { MemberDrawer } from "../gym";
import { MemberFormModal } from "../member-form";
import { RecordPaymentModal } from "../payments";
import { AddReceiptTile } from "./quick/AddReceipt";
import { CheckInSheet, CheckInTile } from "./quick/CheckIn";
import { Sheet } from "./sheet";

/** The look of one choice in the sheet, for the parts that need their own element (a file input, for one). */
export const quickTile = "relative flex min-h-[116px] flex-col justify-between rounded-[18px] bg-chalk p-4 text-left text-[16px] font-semibold leading-tight transition-colors active:bg-line";
export const QuickIcon = ({ children }: { children: ReactNode }) => <span aria-hidden className="flex size-11 items-center justify-center rounded-[13px] bg-iron text-marigold">{children}</span>;

type Doing = null | { is: "pay"; memberId?: string } | { is: "add" } | { is: "checkin" } | { is: "member"; id: string };

/** What the yellow button offers: the four things a front desk does all day. */
export function QuickSheet({ onClose }: { onClose: () => void }) {
  const [doing, setDoing] = useState<Doing>(null);
  const next = useRef<Doing>(null); // the form says what happened and closes itself; this is where to go then
  if (doing?.is === "pay") return <RecordPaymentModal open onClose={onClose} memberId={doing.memberId} />;
  if (doing?.is === "add") return (
    <MemberFormModal onClose={() => (next.current ? setDoing(next.current) : onClose())} onOpenExisting={(id) => { next.current = { is: "member", id }; }}
      onSaved={(m, pay) => { next.current = pay ? { is: "pay", memberId: m.id } : { is: "member", id: m.id }; }} />
  );
  if (doing?.is === "checkin") return <CheckInSheet onClose={onClose} onOpen={(id) => setDoing({ is: "member", id })} onPay={(id) => setDoing({ is: "pay", memberId: id })} />;
  if (doing?.is === "member") return <MemberDrawer memberId={doing.id} onClose={onClose} />;
  return (
    <Sheet title="What do you want to do?" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 pb-2">
        <button type="button" className={quickTile} onClick={() => setDoing({ is: "pay" })}><QuickIcon><Wallet size={22} /></QuickIcon>Record payment</button>
        <AddReceiptTile onClose={onClose} />
        <CheckInTile onClick={() => setDoing({ is: "checkin" })} />
        <button type="button" className={quickTile} onClick={() => setDoing({ is: "add" })}><QuickIcon><UserPlus size={22} /></QuickIcon>Add member</button>
      </div>
    </Sheet>
  );
}
