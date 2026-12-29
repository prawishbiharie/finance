import { Check } from "lucide-react";
import Link from "next/link";
import { use, useId } from "react";

import { SettleDialog } from "@/components/bills/settle-dialog";
import { Money } from "@/components/money";
import { PayeeAvatar } from "@/components/payee-avatar";
import type { OccurrenceAccounts } from "@/components/recurring/occurrence-dialog";
import { RecurringActions } from "@/components/recurring/recurring-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { dueLabel } from "@/lib/labels";
import { fromUnits } from "@/lib/money";
import type { PayTo } from "@/lib/payees";
import { scheduleLabel, upcomingHref } from "@/lib/recurring";
import { upcomingSections } from "@/lib/upcoming";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import type { UpcomingItem } from "@/server/queries";

type Props = {
  accounts: OccurrenceAccounts;
  today: string;
  storageEnabled: boolean;
  /** Where to pay each payee, by lower-case name. */
  payTo?: Record<string, PayTo>;
};

/** One expected payment or receipt with its action. */
export function UpcomingRow({ item, accounts, today, storageEnabled, payTo, compact = false }: Props & { item: UpcomingItem; compact?: boolean }) {
  const format = use(getFormat());
  const income = item.type === "income";
  const overdue = item.dueIn !== null && item.dueIn < 0;
  const document = item.document;
  const recurring = item.recurring;

  return (
    <li className={cn("flex items-center gap-x-4 gap-y-2 py-3", !compact && "flex-wrap px-1 sm:px-3")}>
      <Link href={upcomingHref(item)} className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-sm", !compact && "basis-44")}>
        <PayeeAvatar name={item.name} />
        <span className="flex min-w-0 flex-col">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-sm font-medium hover:underline">{item.name}</span>
            {document && <Badge variant="outline">{document.kind === "payable" ? "Bill" : "Invoice"}</Badge>}
            {document?.status === "partial" && <Badge variant="warning">Partly paid</Badge>}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {recurring ? `${scheduleLabel(recurring.row, format)} · ${item.detail}` : item.detail}
          </span>
        </span>
      </Link>
      {/* Also what a phone shows, where the columns below don't fit. */}
      <span className={cn("flex shrink-0 flex-col items-end", !compact && "sm:hidden")}>
        <Money value={item.amount} currency={item.currency} sign={income ? "always" : "auto"} tone={income ? "flow" : "none"} className="text-sm font-medium" />
        <span className={cn("text-xs whitespace-nowrap text-muted-foreground", overdue && "text-destructive")}>
          {item.date ? (overdue ? dueLabel(item.dueIn) : format.nearDate(item.date)) : "No due date"}
        </span>
      </span>
      {!compact && (
        <>
          <span className="hidden w-24 flex-col sm:flex lg:w-28">
            <span className="text-sm">{item.date ? format.nearDate(item.date) : "No due date"}</span>
            {item.date && (
              <span className={cn("text-xs text-muted-foreground", overdue && "text-destructive")}>{dueLabel(item.dueIn)}</span>
            )}
          </span>
          <Money
            value={item.amount}
            currency={item.currency}
            sign={income ? "always" : "auto"}
            tone={income ? "flow" : "none"}
            className="hidden min-w-24 text-right text-sm font-medium sm:block lg:min-w-28"
          />
        </>
      )}
      {!compact && (
        <span className="flex w-full justify-end sm:w-46">
          {recurring?.actionable && (
            <RecurringActions
              compact
              accounts={accounts}
              today={today}
              target={{
                recurringId: recurring.row.id,
                name: recurring.row.name,
                type: recurring.row.type,
                occurrence: item.date!,
                amount: recurring.row.amount,
                currency: recurring.row.currency,
                categoryId: recurring.row.categoryId,
                splits: recurring.row.splits,
                accountId: recurring.row.accountId,
                payTo: payTo?.[recurring.row.name.toLowerCase()],
              }}
            />
          )}
          {document && (
            <SettleDialog
              document={{
                id: document.id,
                kind: document.kind,
                description: document.description,
                counterparty: document.counterparty,
                currency: document.currency,
                outstanding: fromUnits(document.outstanding),
                issueDate: document.issueDate,
                payTo: payTo?.[document.counterparty.toLowerCase()],
              }}
              accounts={accounts}
              today={today}
              storageEnabled={storageEnabled}
              trigger={
                <Button variant="outline" size="sm">
                  <Check className="size-4" /> {income ? "Mark received" : "Mark paid"}
                </Button>
              }
            />
          )}
          {/* A bill has no menu; its button still lines up with the rows that have one. */}
          {document && !recurring && <span className="ml-1 size-8 shrink-0" aria-hidden="true" />}
        </span>
      )}
    </li>
  );
}

/** What is due up to `until`, in sections. */
export function UpcomingList({ items, until, ...props }: Props & { items: UpcomingItem[]; until: string }) {
  const id = useId();
  const sections = upcomingSections(items, props.today, until);

  return (
    <div className="flex flex-col gap-6">
      {sections.map((section, index) => (
        <section key={section.title} aria-labelledby={`${id}-${index}`} className="flex flex-col gap-2">
          <h2
            id={`${id}-${index}`}
            className={cn("text-sm font-medium text-muted-foreground", section.title === "Overdue" && "text-destructive")}
          >
            {section.title} · {section.items.length}
          </h2>
          <Card>
            <CardContent className="p-2 sm:p-3">
              <ul className="divide-y divide-border">
                {section.items.map((item) => (
                  <UpcomingRow key={item.key} item={item} {...props} />
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      ))}
    </div>
  );
}
