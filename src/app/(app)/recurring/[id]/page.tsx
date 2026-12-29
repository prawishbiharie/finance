import { Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { HistoryButton } from "@/components/audit/history-link";
import { AppPage } from "@/components/layout/app-page";
import { Money } from "@/components/money";
import { NewPriceButton } from "@/components/recurring/new-price-button";
import { DeleteRecurringButton, RecurringActions } from "@/components/recurring/recurring-actions";
import { Detail, DetailLayout, SummaryCard } from "@/components/detail-page";
import { EntryList } from "@/components/transactions/entry-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EditOnly } from "@/components/workspace";
import { daysBetween } from "@/lib/dates";
import { dueLabel } from "@/lib/labels";
import { toUnits } from "@/lib/money";
import { occurrences, perYear, scheduleLabel } from "@/lib/recurring";
import { getFormat } from "@/server/format";
import { priceChanges } from "@/server/insights";
import { itemTitle } from "@/server/page-title";
import { accountOptions, getRecurring, listEntries, payTo, requireFinance } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/recurring/[id]">) {
  return itemTitle("recurring", (await params).id, "Recurring");
}

export default async function RecurringItemPage({ params }: PageProps<"/recurring/[id]">) {
  const format = await getFormat();
  const { id } = await params;
  const { workspaceId, today } = await requireFinance();
  const recurring = await getRecurring(workspaceId, id);
  if (!recurring) notFound();

  const [history, accounts, prices, details] = await Promise.all([
    listEntries(workspaceId, { recurringId: id }, { day: today }),
    accountOptions(workspaceId),
    priceChanges(workspaceId, today),
    payTo(workspaceId),
  ]);
  const changed = prices.find((price) => price.recurringId === id && price.currency === recurring.currency && price.amount !== toUnits(recurring.amount));
  const expense = recurring.type === "expense";
  const amount = toUnits(recurring.amount);
  const dueIn = daysBetween(today, recurring.nextDate);
  const following = occurrences(recurring, "9999-12-31", 4).slice(1);

  return (
    <AppPage
      section={{ label: "Recurring", href: "/recurring" }}
      title={recurring.name}
      ownTitle
      actions={
        <>
          <HistoryButton filters={{ item: id }} name={recurring.name} />
          <EditOnly>
            <Button variant="outline" render={<Link href={`/recurring/${id}/edit`} />}>
              <Pencil className="size-4" /> Edit
            </Button>
          </EditOnly>
          <DeleteRecurringButton recurringId={id} name={recurring.name} />
        </>
      }
    >
      <DetailLayout
        side={
          following.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>After that</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border text-sm">
                  {following.map((date) => (
                    <li key={date} className="py-2">
                      {format.date(date)}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )
        }
      >
        <SummaryCard
          title={recurring.name}
          subtitle={recurring.description}
          figure={<Money value={amount} currency={recurring.currency} tone={expense ? "none" : "flow"} />}
          badge={recurring.ended && <Badge variant="secondary">Ended</Badge>}
          actions={
            !recurring.ended && (
              <RecurringActions
                accounts={accounts}
                today={today}
                target={{
                  recurringId: recurring.id,
                  name: recurring.name,
                  type: recurring.type,
                  occurrence: recurring.nextDate,
                  amount: recurring.amount,
                  currency: recurring.currency,
                  categoryId: recurring.categoryId,
                  splits: recurring.splits,
                  accountId: recurring.accountId,
                  payTo: details[recurring.name.toLowerCase()],
                }}
              />
            )
          }
        >
          {changed && (
            <Detail label="New price">
              <span className="flex flex-wrap items-center gap-2">
                <Money value={changed.amount} currency={changed.currency} /> was paid last
                <NewPriceButton recurringId={id} amount={format.input(changed.amount)} />
              </span>
            </Detail>
          )}
          <Detail label="Type">{expense ? "Expense" : "Income"}</Detail>
          <Detail label="Repeats">{scheduleLabel(recurring, format)}</Detail>
          <Detail label={recurring.splits ? "Categories" : "Category"}>
            <ul className="flex flex-col gap-1">
              {recurring.categories.map((category, index) => (
                <li key={category.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <Link href={`/accounts/${category.id}`} className="underline-offset-4 hover:underline">
                    {category.icon} {category.name}
                  </Link>
                  {recurring.splits && <Money value={recurring.splits[index].amount} currency={recurring.currency} />}
                </li>
              ))}
            </ul>
          </Detail>
          <Detail label={expense ? "Paid from" : "Received in"}>
            {recurring.accountId ? (
              <Link href={`/accounts/${recurring.accountId}`} className="underline-offset-4 hover:underline">
                {recurring.accountName}
              </Link>
            ) : (
              "Chosen each time"
            )}
          </Detail>
          {recurring.ended ? (
            <Detail label="Ended">{format.date(recurring.endDate!)}</Detail>
          ) : (
            <Detail label="Next due">
              {format.date(recurring.nextDate)}
              <span className={dueIn < 0 ? "text-destructive" : "text-muted-foreground"}> · {dueLabel(dueIn)}</span>
            </Detail>
          )}
          <Detail label="A year">
            <Money value={perYear(amount, recurring.frequency)} currency={recurring.currency} />
          </Detail>
          <Detail label="Last recorded">
            {recurring.lastDate ? `${format.date(recurring.lastDate)} · ${history.total} in total` : "Never"}
          </Detail>
        </SummaryCard>

        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent className="px-2 sm:px-3">
            {history.entries.length > 0 ? (
              <EntryList entries={history.entries} />
            ) : (
              <p className="px-2 text-sm text-muted-foreground">Nothing recorded yet. Mark the next one paid when it comes.</p>
            )}
          </CardContent>
        </Card>
      </DetailLayout>
    </AppPage>
  );
}
