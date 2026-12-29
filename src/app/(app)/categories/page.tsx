import { AppPage } from "@/components/layout/app-page";
import { AccountActions } from "@/components/accounts/account-actions";
import { AccountDialog } from "@/components/accounts/account-dialog";
import { CategoryFilterButton } from "@/components/accounts/category-filters";
import { MoneyList } from "@/components/money";
import { RowLink } from "@/components/row-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryColor } from "@/components/charts/categorical";
import { cn } from "@/lib/utils";
import { categoryIcon } from "@/lib/accounts";
import { formatMonth } from "@/lib/dates";
import { listAccounts, monthFlows, requireFinance, usedCurrencies, type Amounts } from "@/server/queries";

export const metadata = { title: "Categories" };

const sections = [
  { kind: "expense", title: "Expense categories", description: "What you spend on." },
  { kind: "income", title: "Income categories", description: "Where money comes from." },
] as const;

export default async function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  const { workspaceId, settings, today } = await requireFinance();
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const [accounts, month, currencies] = await Promise.all([
    listAccounts(workspaceId, { includeArchived: showArchived }),
    monthFlows(workspaceId, today),
    usedCurrencies(workspaceId, settings.baseCurrency),
  ]);

  const monthTotals = new Map<string, Amounts>();
  for (const c of month.categories) {
    const amounts = monthTotals.get(c.accountId) ?? new Map();
    amounts.set(c.currency, (amounts.get(c.currency) ?? 0n) + c.units);
    monthTotals.set(c.accountId, amounts);
  }

  return (
    <AppPage
      title="Categories"
      actions={
        <>
          <CategoryFilterButton archived={showArchived} />
          <AccountDialog variant="category" baseCurrency={settings.baseCurrency} currencies={currencies} />
        </>
      }
    >
      <div className="grid items-start gap-6 xl:grid-cols-2">
      {sections.map((section) => {
        const list = accounts.filter((account) => account.kind === section.kind);
        return (
          <Card key={section.kind}>
            <CardHeader>
              <CardTitle>{section.title}</CardTitle>
              <CardDescription>
                {section.description} Totals for {formatMonth(today)}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {list.length === 0 ? (
                <p className="text-sm text-muted-foreground">None yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {list.map((account) => (
                    <li key={account.id} className="flex items-center gap-3 py-1">
                      <RowLink href={`/categories/${account.id}`} className="-ml-2 flex min-w-0 flex-1 items-center gap-2 px-2 py-2">
                        <span aria-hidden="true" className="w-6 shrink-0 text-center">
                          {categoryIcon(account.icon, account.kind)}
                        </span>
                        <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", categoryColor(section.kind, account.color).fill)} />
                        <span className="truncate text-sm font-medium">{account.name}</span>
                        {account.archivedAt && <Badge variant="secondary">Archived</Badge>}
                        <MoneyList amounts={monthTotals.get(account.id) ?? new Map()} className="ml-auto text-sm" />
                      </RowLink>
                      <AccountActions
                        account={{
                          id: account.id,
                          name: account.name,
                          system: account.system,
                          used: account.used,
                          archived: Boolean(account.archivedAt),
                          icon: categoryIcon(account.icon, account.kind),
                          type: section.kind,
                          color: account.color ?? undefined,
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        );
      })}
      </div>
    </AppPage>
  );
}
