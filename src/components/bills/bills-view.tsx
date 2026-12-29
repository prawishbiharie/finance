import { Check, FileClock } from "lucide-react";
import Link from "next/link";
import { use } from "react";

import type { AccountOption } from "@/components/form/money-fields";
import { Money } from "@/components/money";
import { PayeeAvatar } from "@/components/payee-avatar";
import { SegmentedNav } from "@/components/segmented-nav";
import { SettleDialog } from "@/components/bills/settle-dialog";
import { StatusBadge } from "@/components/bills/bill-status";
import { DocumentActions } from "@/components/transactions/entry-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { EditOnly } from "@/components/workspace";
import { dueLabel } from "@/lib/labels";
import { fromUnits } from "@/lib/money";
import type { PayTo } from "@/lib/payees";
import { upcomingPageHref, type UpcomingPeriod } from "@/lib/upcoming";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import type { DocumentWithStatus } from "@/server/queries";

const filters = [
  { value: "open", label: "Unpaid" },
  { value: "paid", label: "Paid" },
  { value: "all", label: "All" },
] as const;

/**
 * Bills you owe and invoices owed to you (open items in the ledger), with a status filter.
 * Recording an expense or income as "not paid yet" adds one; paying it settles it.
 */
export function BillsView({
  documents: all,
  status: statusParam,
  period,
  accounts,
  today,
  storageEnabled,
  payTo,
}: {
  documents: DocumentWithStatus[];
  status?: string;
  /** The one chosen under Due, kept in the links. */
  period: UpcomingPeriod;
  accounts: { money: AccountOption[]; expense: AccountOption[] };
  today: string;
  storageEnabled: boolean;
  /** Where to pay each payee, by lower-case name. */
  payTo: Record<string, PayTo>;
}) {
  const format = use(getFormat());
  const status = filters.find((f) => f.value === statusParam)?.value ?? "open";
  const documents = all.filter((d) => (status === "all" ? true : status === "paid" ? d.status === "paid" : d.status !== "paid"));

  return (
    <div className="flex flex-col gap-4">
      <SegmentedNav
        label="Status"
        items={filters.map((f) => ({
          href: upcomingPageHref({ view: "bills", status: f.value === "open" ? undefined : f.value, period }),
          label: f.label,
          active: status === f.value,
        }))}
      />

      {documents.length === 0 ? (
        <EmptyState
          icon={<FileClock className="size-5" />}
          title={status === "paid" ? "Nothing paid yet" : status === "all" ? "No bills or invoices yet" : "No open bills or invoices"}
          description={<EditOnly>Record an expense as “not paid yet” to keep track of a bill until you pay it, or income as “not received yet” for money owed to you.</EditOnly>}
        />
      ) : (
        <Card>
          <CardContent className="p-2 sm:p-3">
            <ul className="divide-y divide-border">
              {documents.map((doc) => {
                const payable = doc.kind === "payable";
                return (
                  <li key={doc.id} className="flex flex-wrap items-center gap-x-2 gap-y-2 px-1 py-3 sm:gap-x-4 sm:px-3">
                    <Link
                      href={doc.entryId ? `/transactions/${doc.entryId}` : "/upcoming?view=bills"}
                      className="flex min-w-0 flex-1 basis-44 items-center gap-3"
                    >
                      <PayeeAvatar name={doc.counterparty} />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium hover:underline">{doc.counterparty}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {payable ? "Bill" : "Invoice"} · {doc.description}
                          {doc.reference ? ` · ${doc.reference}` : ""} · {format.date(doc.issueDate)}
                        </span>
                      </span>
                    </Link>
                    <span className="order-1 ml-12 flex flex-col items-start gap-1 sm:order-none sm:ml-0 sm:w-28">
                      <StatusBadge status={doc.status} />
                      {doc.status !== "paid" && (
                        <span className={cn("text-xs text-muted-foreground", doc.status === "overdue" && "text-destructive")}>
                          {dueLabel(doc.dueIn)}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 flex-col items-end sm:w-28">
                      <Money
                        value={doc.status === "paid" ? doc.total : doc.outstanding}
                        currency={doc.currency}
                        sign={payable ? "auto" : "always"}
                        tone={payable ? "none" : "flow"}
                        className="text-sm font-medium"
                      />
                      {doc.status !== "paid" && doc.outstanding < doc.total && (
                        <span className="text-xs text-muted-foreground">
                          of <Money value={doc.total} currency={doc.currency} />
                        </span>
                      )}
                    </span>
                    <span className={cn("order-1 ml-auto flex items-center justify-end gap-1 sm:order-none", status !== "paid" && "sm:w-46")}>
                      {doc.status !== "paid" && (
                        <SettleDialog
                          document={{
                            id: doc.id,
                            kind: doc.kind,
                            description: doc.description,
                            counterparty: doc.counterparty,
                            currency: doc.currency,
                            outstanding: fromUnits(doc.outstanding),
                            issueDate: doc.issueDate,
                            payTo: payTo[doc.counterparty.toLowerCase()],
                          }}
                          accounts={accounts}
                          today={today}
                          storageEnabled={storageEnabled}
                          trigger={
                            <Button variant="outline" size="sm">
                              <Check className="size-4" /> {payable ? "Mark paid" : "Mark received"}
                            </Button>
                          }
                        />
                      )}
                      <DocumentActions documentId={doc.id} name={doc.counterparty} label={payable ? "this bill" : "this invoice"} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
