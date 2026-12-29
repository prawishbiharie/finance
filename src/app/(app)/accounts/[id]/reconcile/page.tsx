import Link from "next/link";
import { notFound } from "next/navigation";

import { CheckChanges } from "@/components/accounts/check-changes";
import { ReconcileForm, RemoveReconciliation } from "@/components/accounts/reconcile";
import { DetailLayout } from "@/components/detail-page";
import { AppPage } from "@/components/layout/app-page";
import { Money } from "@/components/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { accountKinds } from "@/lib/accounts";
import { isIsoDate } from "@/lib/dates";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import { changesSinceCheck, getAccount, reconciliationFor, requireRole } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/accounts/[id]/reconcile">) {
  return itemTitle("account", (await params).id, "Reconcile", (name) => `Reconcile ${name}`);
}

export default async function ReconcilePage({ params, searchParams }: PageProps<"/accounts/[id]/reconcile">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireRole("editor");
  const { id } = await params;
  const { date: asked } = await searchParams;
  const account = await getAccount(workspaceId, id);
  if (!account || accountKinds[account.kind].group !== "money") notFound();

  const date = isIsoDate(asked) && asked <= today ? asked : today;
  const data = await reconciliationFor(workspaceId, id, date);
  const broken = data.current && data.current.off !== 0n ? { check: data.current, ...(await changesSinceCheck(workspaceId, id, data.current.id)) } : undefined;
  const currency = account.currency!;
  const owed = accountKinds[account.kind].type === "liability";
  const sign = owed ? -1n : 1n;

  return (
    <AppPage section={{ label: account.name, href: `/accounts/${id}` }} title="Reconcile">
      <DetailLayout
        side={
          <Card>
            <CardHeader>
              <CardTitle>Past checks</CardTitle>
            </CardHeader>
            <CardContent>
              {data.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">None yet.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {data.history.map((row) => (
                    <li key={row.id} className="flex items-center gap-2 py-2.5 text-sm">
                      <div className="min-w-0 flex-1">
                        <Link href={`/accounts/${id}/reconcile?date=${row.date}`} className="hover:underline">
                          {format.date(row.date)}
                        </Link>
                        {row.off === 0n ? (
                          <span className="block text-xs text-muted-foreground">Still matches</span>
                        ) : (
                          <span className="block text-xs text-destructive">
                            No longer matches: off by {format.money(row.off, currency, { sign: "never" })}.{" "}
                            <Link href={`/accounts/${id}/reconcile?date=${row.date}`} className="whitespace-nowrap underline underline-offset-4">
                              See why
                            </Link>
                          </span>
                        )}
                      </div>
                      <Money value={row.balance * sign} currency={currency} />
                      <RemoveReconciliation id={row.id} date={row.date} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        }
      >
        {broken && <CheckChanges {...broken} currency={currency} timeZone={settings.timeZone} />}
        <ReconcileForm
          // A new date is a new statement: what was typed and unticked starts over.
          key={date}
          accountId={id}
          currency={currency}
          owed={owed}
          date={date}
          today={today}
          balance={data.balance}
          lines={data.lines.map(({ entryId, date, amount, description, counterparty, wasPending, addedLater }) => ({ entryId, date, amount, description, counterparty, wasPending, addedLater }))}
          hidden={data.hidden}
          saved={data.current && { balance: data.current.balance, pendingEntryIds: data.current.pendingEntryIds }}
          previousDate={data.previous?.date}
        />
      </DetailLayout>
    </AppPage>
  );
}
