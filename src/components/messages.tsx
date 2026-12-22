"use client";
// Placeholder so this branch runs by itself. The messages part owns this file.
import type { TemplateKey } from "@/lib/types";
import { Modal } from "./ui";

export function ReminderModal({ open, onClose, memberIds }: { open: boolean; onClose: () => void; memberIds: string[]; initialTemplate?: TemplateKey }) {
  return <Modal open={open} onClose={onClose} title="Send a reminder"><p className="text-sm">{memberIds.length} members</p></Modal>;
}
export function SendNext() { return null; }
