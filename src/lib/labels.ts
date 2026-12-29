import type { Format } from "@/lib/format";
import type { BillState, DocumentStatus } from "@/server/queries";
import type { EntryKind } from "@/db/schema/ledger";

/** How each entry kind reads, and which way it moves money for list colouring. */
export const entryKinds: Record<EntryKind, { label: string; flow: "in" | "out" | "neutral" }> = {
  expense: { label: "Expense", flow: "out" },
  income: { label: "Income", flow: "in" },
  transfer: { label: "Transfer", flow: "neutral" },
  payable: { label: "Bill", flow: "out" },
  receivable: { label: "Invoice", flow: "in" },
  payment: { label: "Bill paid", flow: "neutral" },
  receipt: { label: "Invoice paid", flow: "neutral" },
  opening: { label: "Opening balance", flow: "neutral" },
  refund: { label: "Refund", flow: "in" },
};

/**
 * Payments of bills and invoices. The ledger keeps them as entries of their own, but they are
 * shown inside their bill or invoice rather than as transactions.
 */
export const settlementKinds: EntryKind[] = ["payment", "receipt"];

/** The kinds listed as transactions (and offered in the type filter). */
export const listedKinds = (Object.keys(entryKinds) as EntryKind[]).filter((kind) => !settlementKinds.includes(kind));

export const documentStatuses: Record<
  DocumentStatus,
  { label: string; variant: "secondary" | "warning" | "success" | "destructive" }
> = {
  open: { label: "Unpaid", variant: "secondary" },
  partial: { label: "Partly paid", variant: "warning" },
  overdue: { label: "Overdue", variant: "destructive" },
  paid: { label: "Paid", variant: "success" },
};

/** "Due today", "Due in 3 days", "2 days overdue". */
export function dueLabel(dueIn: number | null, paid = false) {
  if (dueIn === null) return "No due date";
  if (paid) return "";
  if (dueIn === 0) return "Due today";
  if (dueIn === 1) return "Due tomorrow";
  if (dueIn > 1) return `Due in ${dueIn} days`;
  return dueIn === -1 ? "1 day overdue" : `${-dueIn} days overdue`;
}

/**
 * How a bill or invoice reads in a transaction list: a badge with its state ("Bill", "Overdue",
 * "Paid Dec 23") and what goes in the account column (where it was paid from, or "Unpaid").
 */
export function billLabels(kind: "payable" | "receivable", bill: BillState, format: Format) {
  const badge =
    bill.status === "paid"
      ? `${kind === "payable" ? "Paid" : "Received"}${bill.settledOn ? ` ${format.nearDate(bill.settledOn)}` : ""}`
      : bill.status === "open"
        ? entryKinds[kind].label
        : documentStatuses[bill.status].label;
  const variant = bill.status === "overdue" ? "destructive" : bill.status === "partial" ? "warning" : "outline";
  const unpaid = bill.dueDate ? `Unpaid · due ${format.nearDate(bill.dueDate)}` : "Unpaid";
  return {
    badge,
    variant,
    account: bill.settledVia.length > 0 ? bill.settledVia.join(", ") : unpaid,
  } as const;
}
