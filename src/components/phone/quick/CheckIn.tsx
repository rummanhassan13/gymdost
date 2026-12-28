"use client";
import { DoorOpen } from "lucide-react";
import { QuickIcon, quickTile } from "../QuickSheet";

export { CheckInSheet } from "../CheckInSheet";
export const CheckInTile = ({ onClick }: { onClick: () => void }) => <button type="button" className={quickTile} onClick={onClick}><QuickIcon><DoorOpen size={22} /></QuickIcon>Check someone in</button>;
