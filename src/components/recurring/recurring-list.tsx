import { use } from "react";

import { Money } from "@/components/money";
import { PayeeAvatar } from "@/components/payee-avatar";
import { RowLink } from "@/components/row-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { scheduleLabel } from "@/lib/recurring";
import { getFormat } from "@/server/format";
import { monthlyAmount, sumInBase, type Rates, type RecurringRow } from "@/server/queries";

/** Every recurring item, expenses and income apart, with what they add up to per month. */
export function RecurringList({ rows, baseCurrency, rates }: { rows: RecurringRow[]; baseCurrency: string; rates: Rates }) {
  const format = use(getFormat());
  const groups = [
    { title: "Expenses", rows: rows.filter((r) => r.type === "expense") },
    { title: "Income", rows: rows.filter((r) => r.type === "income") },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => {
        const total = sumInBase(group.rows.filter((row) => !row.ended).map(monthlyAmount), baseCurrency, rates);
        return (
          <Card key={group.title}>
            <CardHeader>
              <CardTitle>{group.title}</CardTitle>
              <CardAction className="text-sm leading-5 text-muted-foreground tabular-nums">
                About {format.money(total.total, baseCurrency)} a month
              </CardAction>
            </CardHeader>
            <CardContent className="px-2 sm:px-3">
              <ul className="divide-y divide-border">
                {group.rows.map((row) => (
                  <li key={row.id}>
                    <RowLink
                      href={`/recurring/${row.id}`}
                      className="flex items-center gap-4 px-1 py-3 sm:px-3"
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-3">
                        <PayeeAvatar name={row.name} />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-medium">{row.name}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {scheduleLabel(row, format)} · {row.categories.map((category) => category.name).join(", ")}
                          </span>
                        </span>
                      </span>
                      {/* On a phone the date goes under the amount. */}
                      <span className="flex shrink-0 flex-col-reverse items-end gap-x-4 sm:flex-row sm:items-center">
                        <span className="text-xs text-muted-foreground sm:w-32 sm:text-sm">
                          {row.ended ? <Badge variant="secondary">Ended</Badge> : `Next ${format.nearDate(row.nextDate)}`}
                        </span>
                        <Money value={row.amount} currency={row.currency} tone={row.type === "income" ? "flow" : "none"} className="text-right text-sm font-medium sm:min-w-28" />
                      </span>
                    </RowLink>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
