"use client";
import { Camera, ScanText } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { addReceipts, useLeft, useReceiptPicker } from "../../receipts";
import { QuickIcon, quickTile } from "../QuickSheet";

/** Tap it to choose pictures from the phone; the small camera in the corner takes one instead. Then on to Receipts, where they are read. */
export function AddReceiptTile({ onClose }: { onClose: () => void }) {
  const router = useRouter(), path = usePathname(), left = useLeft();
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const add = async (files: File[]) => {
    const last = await addReceipts(files); // goes on, and says so, even if the sheet is closed meanwhile
    if (!last || !here.current) return;
    if (path !== "/app/inbox") router.push("/app/inbox");
    onClose();
  };
  const pick = useReceiptPicker((f) => void add(f));
  return (
    <div className="relative flex">
      {pick.inputs}
      <button type="button" className={`${quickTile} flex-1`} disabled={left > 0} onClick={pick.photos} aria-busy={left > 0}>
        <QuickIcon>{left > 0 ? <span className="wait size-3 rounded-full !bg-marigold" /> : <ScanText size={22} />}</QuickIcon>
        <span role="status">{left > 0 ? `Adding ${left} ${left === 1 ? "picture" : "pictures"}…` : "Add a receipt"}</span>
      </button>
      {left === 0 && <button type="button" aria-label="Take a photo of a receipt" onClick={pick.camera} className="absolute right-3 top-3 flex size-12 items-center justify-center rounded-full bg-paper text-ink active:bg-line"><Camera size={21} aria-hidden /></button>}
    </div>
  );
}
