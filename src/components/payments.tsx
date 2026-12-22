"use client";
/** Stand-in until the "money" part is merged: same names and props. Keep the owner's version. */
import type { Payment } from "@/lib/types";
import { Modal } from "./ui";

export function RecordPaymentModal({ open, onClose, memberId }: { open: boolean; onClose: () => void; memberId?: string }) {
  return <Modal open={open} onClose={onClose} title="Record a payment"><p className="text-sm">{memberId}</p></Modal>;
}
export function ReversePaymentModal({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  return <Modal open={!!payment} onClose={onClose} title="Reverse a payment"><p /></Modal>;
}
