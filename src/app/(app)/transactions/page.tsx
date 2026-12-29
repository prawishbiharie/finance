import { TransactionDataMenu } from "@/components/transactions/data-menu";
import { Plus, Receipt } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { use } from "react";

import { FilterChips, periodLabel, type Chip } from "@/components/filter-chips";
import { AppPage } from "@/components/layout/app-page";
import { SummaryLayout, SummaryToggle } from "@/components/transactions/summary-panel";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { Pager } from "@/components/pager";
import { EntryList } from "@/components/transactions/entry-list";
import { SelectButton, SelectionBar, SelectionProvider } from "@/components/transactions/selection";
import { TransactionFilterButton, TransactionSearch } from "@/components/transactions/transaction-filters";
import { AddTransactionButton } from "@/components/transactions/add-transaction-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { EditOnly } from "@/components/workspace";
import { accountKinds } from "@/lib/accounts";
import {
  entryFilterQuery,
  parseEntryFilters,
  toQueryString,
  transactionsHref,
  type EntryFilterParams,
} from "@/lib/entry-filters";
import { entryKinds } from "@/lib/labels";
import { getFormat } from "@/server/format";
import {
  accountOptions,
  entryStats,
  entryTotals,
  latestRates,
  listAccounts,
  listEntries,
  listPayees,
  requireFinance,
  tagOptions,
  toBase,
} from "@/server/queries";

export const metadata = { title: "Transactions" };

/** One removable chip per active filter; removing it keeps the rest. */
function Chips({ filters, names, tag }: { filters: EntryFilterParams; names: Map<string, string>; tag?: { name: string; color: string } }) {
  const format = use(getFormat());
  const without = (off: Partial<EntryFilterParams>) => transactionsHref({ ...filters, ...off });
  const chips: Chip[] = [];
  if (tag) chips.push({ label: tag.name, color: tag.color, href: without({ tagId: undefined }) });
  if (filters.q) chips.push({ label: `“${filters.q}”`, href: without({ q: undefined }) });
  if (filters.kind) chips.push({ label: entryKinds[filters.kind].label, href: without({ kind: undefined }) });
  if (filters.accountId) chips.push({ label: names.get(filters.accountId) ?? "Account", href: without({ accountId: undefined }) });
  if (filters.payee) chips.push({ label: filters.payee, href: without({ payee: undefined }) });
  if (filters.from || filters.to) chips.push({ label: periodLabel(filters, format), href: without({ from: undefined, to: undefined }) });
  if (filters.receipts) chips.push({ label: "With receipts", href: without({ receipts: undefined }) });
  return <FilterChips chips={chips} clearHref={transactionsHref({})} />;
}

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const { page: pageParam, ...filters } = parseEntryFilters(await searchParams);
  const filtered = Boolean(
    filters.q || filters.kind || filters.accountId || filters.tagId || filters.payee || filters.from || filters.to || filters.receipts,
  );

  const [{ entries, page, pages, total }, totals, accounts, tags, rates, payees, options] = await Promise.all([
    listEntries(workspaceId, { ...filters, page: pageParam }, { day: today }),
    entryTotals(workspaceId, filters),
    listAccounts(workspaceId, { includeArchived: true }),
    tagOptions(workspaceId),
    latestRates(workspaceId, base),
    listPayees(workspaceId),
    accountOptions(workspaceId),
  ]);
  // A page past the end (an old link, or rows deleted since): go to the last page there is.
  if (entries.length === 0 && total > 0) {
    const query = toQueryString({ ...entryFilterQuery(filters), page: pages > 1 ? String(pages) : undefined });
    redirect(query ? `/transactions?${query}` : "/transactions");
  }
  const stats = await entryStats(workspaceId, filters, base, rates);
  const income = toBase(totals.income, base, rates);
  const spending = toBase(totals.spending, base, rates);
  const missing = [...new Set([...income.missing, ...spending.missing])];

  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const option = (a: (typeof accounts)[number]) => ({ value: a.id, label: a.archivedAt ? `${a.name} (archived)` : a.name });
  const filterOptions = {
    accounts: accounts.filter((a) => accountKinds[a.kind].group !== "category").map(option),
    categories: accounts.filter((a) => accountKinds[a.kind].group === "category").map(option),
    tags: tags.map((t) => ({ value: t.id, label: t.name })),
    payees: payees.filter((p) => p.entries > 0).map((p) => ({ value: p.name, label: p.name, entries: p.entries })),
  };
  const activeTag = tags.find((t) => t.id === filters.tagId);
  const exportQuery = toQueryString(entryFilterQuery(filters));

  return (
    <SelectionProvider ids={entries.map((entry) => entry.id)}>
      <AppPage
        title="Transactions"
        actions={
          <>
            <TransactionSearch filters={filters} />
            <TransactionFilterButton filters={filters} options={filterOptions} today={today} />
            {entries.length > 0 && <SelectButton />}
            <TransactionDataMenu exportHref={`/api/export/transactions${exportQuery ? `?${exportQuery}` : ""}`} />
            <span aria-hidden="true" className="h-6 w-px bg-border max-sm:hidden" />
            <AddTransactionButton>
              <Plus className="size-4" /> Add
            </AddTransactionButton>
            <SummaryToggle />
          </>
        }
      >
        <Chips filters={filters} names={names} tag={activeTag} />

        <SummaryLayout
          summary={
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle>Summary</CardTitle>
                  <CardDescription>
                    {total} transaction{total === 1 ? "" : "s"}
                    {filtered ? " matching" : ""} · in {base}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5 text-sm xl:flex xl:flex-col">
                    <div className="flex flex-col justify-between gap-1 xl:flex-row xl:gap-3">
                      <dt className="text-muted-foreground">Income</dt>
                      <dd className="font-medium">
                        <Money value={income.total} currency={base} />
                      </dd>
                    </div>
                    <div className="flex flex-col justify-between gap-1 xl:flex-row xl:gap-3">
                      <dt className="text-muted-foreground">Spending</dt>
                      <dd className="font-medium">
                        <Money value={spending.total} currency={base} />
                      </dd>
                    </div>
                    <div className="flex flex-col justify-between gap-1 xl:flex-row xl:gap-3 xl:border-t xl:border-border xl:pt-2.5">
                      <dt className="font-medium">Net</dt>
                      <dd className="font-semibold">
                        <Money
                          value={income.total - spending.total}
                          currency={base}
                          sign="exceptZero"
                          tone="net"
                        />
                      </dd>
                    </div>
                  </dl>
                  <dl className="mt-3 flex flex-col gap-2 border-t border-border pt-3 text-sm max-xl:hidden">
                    {[
                      { label: "Largest expense", value: <Money value={stats.largestExpense} currency={base} /> },
                      { label: "Average expense", value: <Money value={stats.averageExpense} currency={base} /> },
                      { label: "First transaction", value: stats.first && format.date(stats.first) },
                      { label: "Last transaction", value: stats.last && format.date(stats.last) },
                    ].map((row) => (
                      <div key={row.label} className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{row.label}</dt>
                        <dd className="font-medium">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <MissingRates variant="note" currencies={missing} base={base} className="mt-3" />
                  <p className="mt-3 text-xs text-muted-foreground max-xl:hidden">
                    Transfers and bill payments move money between your own accounts, so they count as neither.
                  </p>
                </CardContent>
              </Card>
          }
        >
          <Card className="overflow-hidden">
            <SelectionBar categories={{ expense: options.expense, income: options.income }} tags={tags} />
            {entries.length === 0 ? (
              <EmptyState
                icon={<Receipt className="size-5" />}
                title={filtered ? "No matching transactions" : "No transactions yet"}
                description={filtered ? "Try other filters, or clear them." : <EditOnly>Record your first expense, income or transfer.</EditOnly>}
                action={
                  filtered ? (
                    <Button variant="outline" render={<Link href="/transactions" />}>
                      Clear filters
                    </Button>
                  ) : (
                    <AddTransactionButton>Add a transaction</AddTransactionButton>
                  )
                }
                className="border-0 py-16"
              />
            ) : (
              <EntryList entries={entries} selectable groupByDate dayTotals={{ currency: base, byDay: stats.days }} />
            )}
          </Card>
          <Pager page={page} pages={pages} params={entryFilterQuery(filters)} basePath="/transactions" />
        </SummaryLayout>
      </AppPage>
    </SelectionProvider>
  );
}
