"use client";
import { DoorOpen } from "lucide-react";
import { QuickIcon, quickTile } from "../QuickSheet";
import { Sheet } from "../sheet";

export const CheckInTile = ({ onClick }: { onClick: () => void }) => <button type="button" className={quickTile} onClick={onClick}><QuickIcon><DoorOpen size={22} /></QuickIcon>Check someone in</button>;

export function CheckInSheet({ onClose }: { onClose: () => void; onOpen: (memberId: string) => void; onPay: (memberId: string) => void }) {
  return <Sheet title="Check someone in" onClose={onClose}><p /></Sheet>;
}
