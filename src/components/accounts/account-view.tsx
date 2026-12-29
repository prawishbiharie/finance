import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DetailLayout, SummaryCard } from "@/components/detail-page";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { accountKinds, categoryIcon } from "@/lib/accounts";
import { AccountIcon } from "@/components/accounts/account-icon";
import { AccountExtras } from "@/components/accounts/account-extras";
import { bankOptions } from "@/lib/account-details";
import { CategoryOverview } from "@/components/accounts/category-overview";
import { AccountActions } from "@/components/accounts/account-actions";
import { BalanceChart } from "@/components/accounts/balance-chart";
import { Money, MoneyList } from "@/components/money";
import { AppPage } from "@/components/layout/app-page";
import { LinkSelect } from "@/components/link-select";
import { Pager } from "@/components/pager";
import { EditOnly } from "@/components/workspace";
import { pageNumber } from "@/lib/entry-filters";
import { entryKinds } from "@/lib/labels";
import { movementPeriod, parseRange, rangeNote, rangeOptions, rangeStart, sampleDays, type RangeKey } from "@/lib/ranges";
import { getFormat } from "@/server/format";
import { accountLedger, accountTrends, firstEntryDate, listAccounts, reconciliationHistory, requireFinance } from "@/server/queries";

/** One account's or category's page; `base` is where it lives, for its own links. */
export async function AccountView({
  id,
  page,
  range: chosen,
  base,
}: {
  id: string;
  page?: string | string[];
  /** The period of a money account's chart. */
  range?: string | string[];
  base: "/accounts" | "/categories";
}) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const [ledger, accounts] = await Promise.all([
    accountLedger(workspaceId, id, { page: pageNumber(page) }),
    listAccounts(workspaceId, { includeArchived: true }),
  ]);
  if (!ledger) notFound();
  const { account, lines } = ledger;
  const listed = accounts.find((a) => a.id === id);
  const meta = accountKinds[account.kind];
  // Each kind has one address, so the menu shows where you are.
  const home = meta.group === "category" ? "/categories" : "/accounts";
  if (home !== base) redirect(`${home}/${id}`);
  const money = meta.group === "money";
  const [[lastCheck], first] = await Promise.all([money ? reconciliationHistory(workspaceId, id) : [], money ? firstEntryDate(workspaceId, id) : undefined]);
  // What is owed reads as a minus, as in the account lists: a charge is money out, a repayment money in.
  const sign = meta.type === "liability" ? -1n : 1n;
  const balances = new Map([...(listed?.balances ?? [])].map(([currency, units]) => [currency, units * sign]));
  const multiCurrency = !account.currency;
  // The chart starts no earlier than the account itself: there was no balance to compare with before.
  const range = parseRange(chosen, "1m");
  const from = first && rangeStart(range, today, first);
  const start = from && from < first ? first : from;
  const days = start && start < today ? sampleDays(start, today) : [];
  const trend = (await accountTrends(workspaceId, days, [account])).get(id)?.map((units) => units * sign);
  /** This page with another period, on the same page of transactions. */
  const rangeHref = (key: RangeKey) => {
    const search = new URLSearchParams();
    if (key !== "1m") search.set("range", key);
    if (ledger.page > 1) search.set("page", String(ledger.page));
    return search.size ? `${base}/${id}?${search}` : `${base}/${id}`;
  };
  // A bill or invoice may be dated ahead: it is listed, but the balance is today's.
  const ahead = new Map<string, bigint>();
  for (const line of lines) if (line.date > today) ahead.set(line.currency, (ahead.get(line.currency) ?? 0n) + line.amount * sign);
  const section =
    meta.group === "category" ? { label: "Categories", href: "/categories" } : { label: "Accounts", href: "/accounts" };

  const transactions = (
    <>
      {lines.length === 0 ? (
        <EmptyState title="No transactions yet" description="Transactions on this account will show up here." />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Transactions</CardTitle>
          </CardHeader>
          <CardContent className="px-2 pb-2 sm:px-3 sm:pb-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28 max-sm:hidden">Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">
                    Amount
                    {!multiCurrency && <span className="block text-xs font-normal sm:hidden">Balance</span>}
                  </TableHead>
                  {!multiCurrency && <TableHead className="text-right max-sm:hidden">Balance</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line) => (
                  <TableRow key={line.postingId}>
                    <TableCell className="text-muted-foreground tabular-nums max-sm:hidden">{format.date(line.date)}</TableCell>
                    <TableCell>
                      <Link href={`/transactions/${line.entryId}`} className="hover:underline">
                        {line.description}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        <span className="sm:hidden">{format.date(line.date)} · </span>
                        {entryKinds[line.kind].label}
                        {line.counterparty ? ` · ${line.counterparty}` : ""}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={line.amount * sign} currency={line.currency} sign={meta.group === "category" ? "auto" : "exceptZero"} tone={meta.group === "money" || account.kind === "income" ? "flow" : "none"} />
                      {/* A phone has no room for a third column. */}
                      {!multiCurrency && (
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          <Money value={line.running * sign} currency={line.currency} />
                        </span>
                      )}
                    </TableCell>
                    {!multiCurrency && (
                      <TableCell className="text-right max-sm:hidden">
                        <Money value={line.running * sign} currency={line.currency} tone={account.type === "liability" ? "none" : "balance"} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <Pager page={ledger.page} pages={ledger.pages} params={{ range: range === "1m" ? undefined : range }} basePath={`${base}/${account.id}`} />
    </>
  );

  return (
    <AppPage
      section={section}
      title={account.name}
      ownTitle
      actions={
        <>
          {trend && <LinkSelect label="Period" value={range} options={rangeOptions(rangeHref)} />}
          <AccountActions
            banks={bankOptions(accounts)}
            redirectTo={base}
            money={meta.group === "money" ? { id: account.id, name: account.name, kind: account.kind, details: account.details } : undefined}
            account={{ id: account.id, name: account.name, system: account.system, used: listed?.used ?? true, archived: Boolean(account.archivedAt), icon: meta.group === "category" ? categoryIcon(account.icon, account.kind) : undefined, type: account.kind === "expense" || account.kind === "income" ? account.kind : undefined, color: account.color ?? undefined }}
          />
        </>
      }
    >
      {meta.group === "category" && (
        <>
          <div className="flex items-center gap-3">
            <AccountIcon kind={account.kind} icon={account.icon} className="size-11" />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold">{account.name}</h1>
              <p className="text-sm text-muted-foreground">{meta.label}</p>
            </div>
            {account.archivedAt && <Badge variant="secondary">Archived</Badge>}
          </div>
          <CategoryOverview workspaceId={workspaceId} id={account.id} type={account.kind as "expense" | "income"} baseCurrency={settings.baseCurrency} today={today}>
            {transactions}
          </CategoryOverview>
        </>
      )}
      {meta.group !== "category" && (
        <DetailLayout
          side={
            <AccountExtras
              workspaceId={workspaceId}
              account={listed!}
              today={today}
              period={trend && start ? movementPeriod(start, first) : undefined}
              lastCheck={lastCheck}
              lastActivity={ledger.page === 1 ? lines[0]?.date : undefined}
              ahead={ahead}
            />
          }
          below={transactions}
        >
          <SummaryCard
            title={account.name}
            subtitle={account.currency ? `${meta.label} · ${account.currency}` : meta.label}
            mark={<AccountIcon kind={account.kind} icon={account.icon} className="size-11" />}
            figure={
              // Nothing recorded yet: zero in the account's currency, as in the account lists.
              balances.size ? (
                <MoneyList amounts={balances} tone={account.type === "liability" ? "none" : "balance"} />
              ) : (
                <Money value={0n} currency={account.currency ?? settings.baseCurrency} />
              )
            }
            badge={account.archivedAt && <Badge variant="secondary">Archived</Badge>}
            chart={
              trend && (
                <BalanceChart days={days} balances={trend} currency={account.currency!} period={start === first ? `since ${format.date(first!)}` : rangeNote(range)} />
              )
            }
            actions={
              meta.group === "money" && (
                <EditOnly>
                  <Button variant="outline" render={<Link href={`/accounts/${account.id}/reconcile`} />}>
                    <CheckCheck className="size-4" aria-hidden="true" /> Reconcile
                  </Button>
                </EditOnly>
              )
            }
          />
        </DetailLayout>
      )}
    </AppPage>
  );
}
