"use client";
// Placeholder so this branch runs by itself. The payments part owns this file.
import type { Payment } from "@/lib/types";
import { Modal } from "./ui";

export function RecordPaymentModal({ open, onClose, memberId }: { open: boolean; onClose: () => void; memberId?: string }) {
  return <Modal open={open} onClose={onClose} title="Record a payment"><p className="text-sm text-ink-2">Payment form for {memberId}</p></Modal>;
}
export function ReversePaymentModal({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  return <Modal open={!!payment} onClose={onClose} title="Reverse this payment"><p className="text-sm text-ink-2">Receipt {payment?.receiptNo}</p></Modal>;
}
