"use client";
import { ScanText } from "lucide-react";
import Link from "next/link";
import { QuickIcon, quickTile } from "../QuickSheet";

export function AddReceiptTile({ onClose }: { onClose: () => void }) {
  return <Link href="/app/inbox" onClick={onClose} className={quickTile}><QuickIcon><ScanText size={22} /></QuickIcon>Add a receipt</Link>;
}
