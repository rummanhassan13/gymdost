"use client";
/** Stub so this branch builds. The "people" part owns this file: keep theirs when merging. */
import { Drawer } from "./ui";

export function MemberDrawer({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  return <Drawer open={!!memberId} onClose={onClose} title="Member"><p className="p-5 text-sm text-ink-3">The member&apos;s profile opens here.</p></Drawer>;
}
