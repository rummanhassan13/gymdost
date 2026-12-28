"use client";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AppHeader } from "@/components/phone/kit";
import { usePhone } from "@/components/phone/use-phone";
import { Button, Panel } from "@/components/ui";
import { act, api, useApi } from "@/lib/api";
import type { Invoice } from "@/lib/billing-types";
import { pkr } from "@/lib/format";

export function TestPayment() {
  const id = useSearchParams().get("invoice");
  const { data: i, error } = useApi<Invoice>(id ? `/api/billing/invoices/${id}` : null);
  const [busy, setBusy] = useState(false);
  const phone = usePhone();
  return (
    <>{phone && <AppHeader title="Test payment" />}
    <Panel className="mx-auto max-w-[460px] overflow-hidden">
      <p className="bg-overdue px-5 py-3 text-center font-semibold text-white">TEST MONEY. No real payment happens here.</p>
      <div className="space-y-4 p-6 text-center">
        <p className="text-sm text-ink-2">{error ? error.message : i ? `Invoice ${i.number}` : "Loading…"}</p>
        {i && <p className="text-[32px] font-semibold">{pkr(i.amount)}</p>}
        <Button variant="dark" className="app:w-full" disabled={!i || i.status !== "open" || busy} onClick={async () => { setBusy(true); if (await act(() => api.post("/api/billing/test-payment", { invoiceId: id }))) location.href = "/app/billing"; else setBusy(false); }}>Pretend to pay</Button>
        <p><a href="/app/billing" className="text-sm underline app:inline-flex app:min-h-11 app:items-center app:text-[16px]">Go back without paying</a></p>
      </div>
    </Panel></>
  );
}
