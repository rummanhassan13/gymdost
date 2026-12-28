import { notFound } from "next/navigation";
import { testMoneyAllowed } from "@/server/billing/provider";
import { TestPayment } from "./TestPayment";

/** Stands in for a payment company's page. Gives "not found" on a real site. */
export default function Page() {
  if (!testMoneyAllowed()) notFound();
  return <TestPayment />;
}
