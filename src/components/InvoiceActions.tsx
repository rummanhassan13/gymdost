"use client";
import { useState } from "react";
import { act, api } from "@/lib/api";
import type { Invoice } from "@/lib/billing-types";
import { pkr } from "@/lib/format";
import { ReasonForm } from "./AdminShell";
import { Button, Field, inputCls, Modal } from "./ui";

/** Mark paid, send back or cancel one of the invoices GymDost sent a gym. */
export function InvoiceActions({ invoice: i, gym }: { invoice: Invoice; gym: string }) {
  const [open, setOpen] = useState<"paid" | "send_back" | "void" | null>(null);
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  if (i.status !== "open" && i.status !== "submitted") return null;
  const send = async (body: object, title: string) => { setBusy(true); if (await act(() => api.post(`/api/admin/invoices/${i.id}`, body), { title })) setOpen(null); setBusy(false); };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={i.status === "submitted" ? "dark" : "outline"} onClick={() => setOpen("paid")}>Mark paid</Button>
      {i.status === "submitted" && <Button size="sm" onClick={() => setOpen("send_back")}>Send back</Button>}
      <Button size="sm" variant="ghost" onClick={() => setOpen("void")}>Cancel invoice</Button>
      <Modal open={open === "paid"} onClose={() => setOpen(null)} title={`${pkr(i.amount)} from ${gym}`} width={440}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send({ action: "paid", ref: ref || null }, "Marked paid"); }}>
          <p className="text-sm text-ink-2">{i.ref ? <>Find transaction <span className="font-mono font-medium text-ink">{i.ref}</span> for exactly {pkr(i.amount)} in GymDost&apos;s own bank or wallet app. A screenshot isn&apos;t proof.</> : <>Only do this once you&apos;ve seen {pkr(i.amount)} in GymDost&apos;s own account.</>}</p>
          {!i.ref && <Field label="Transaction ID (leave empty for cash)"><input className={inputCls} value={ref} maxLength={80} onChange={(e) => setRef(e.target.value)} /></Field>}
          <div className="flex justify-end gap-2"><Button type="button" onClick={() => setOpen(null)}>Not yet</Button><Button variant="dark" type="submit" disabled={busy}>The money is here</Button></div>
        </form>
      </Modal>
      <Modal open={open === "send_back"} onClose={() => setOpen(null)} title="Send back" width={440}>
        <ReasonForm label="What should the owner know?" hint="They see this next to the invoice." button="Send back" onDone={(reason) => send({ action: "send_back", reason }, "Sent back to the owner")} />
      </Modal>
      <Modal open={open === "void"} onClose={() => setOpen(null)} title={`Cancel invoice ${i.number}`} width={440}>
        <ReasonForm danger label="Why?" hint="The owner sees this. The gym won't be asked for this month's payment again." button="Cancel this invoice" onDone={(reason) => send({ action: "void", reason }, "Invoice cancelled")} />
      </Modal>
    </div>
  );
}
