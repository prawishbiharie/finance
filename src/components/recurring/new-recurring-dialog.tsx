import { RouteDialog } from "@/components/form/route-dialog";
import { RecurringForm } from "@/components/recurring/recurring-form";
import { accountKinds } from "@/lib/accounts";
import { addMonths } from "@/lib/dates";
import { fromUnits } from "@/lib/money";
import type { RecurringInput } from "@/lib/schemas";
import { getFormat } from "@/server/format";
import { getEntry, recentCounterparties, usedCurrencies, type accountOptions } from "@/server/queries";

/** New recurring item; `type=income` starts as income, `from=<transaction>` copies a transaction. */
export async function NewRecurringDialog({
  workspaceId,
  baseCurrency,
  today,
  accounts,
  type,
  from,
}: {
  workspaceId: string;
  baseCurrency: string;
  today: string;
  accounts: Awaited<ReturnType<typeof accountOptions>>;
  type?: string;
  from?: string;
}) {
  const format = await getFormat();
  const [currencies, payees] = await Promise.all([usedCurrencies(workspaceId, baseCurrency), recentCounterparties(workspaceId)]);

  let defaults: RecurringInput = {
    type: type === "income" ? "income" : "expense",
    name: "",
    description: "",
    amount: "",
    currency: baseCurrency,
    categoryId: "",
    splits: [],
    accountId: accounts.money.length === 1 ? accounts.money[0].id : "",
    frequency: "monthly",
    nextDate: today,
    endDate: "",
  };

  // "Make recurring" from a transaction: same payee, amount, categories and account, a month later.
  const source = from ? await getEntry(workspaceId, from, today) : undefined;
  const lines = (source?.postings ?? [])
    .filter((p) => p.accountType === "expense" || p.accountType === "income")
    .map((p) => ({ type: p.accountType as "expense" | "income", categoryId: p.accountId, amount: format.input(p.amount.replace("-", "")) }));
  if (source && lines.length > 0 && source.entry.kind !== "refund") {
    const account = source.postings.find((p) => accountKinds[p.accountKind].group === "money");
    defaults = {
      ...defaults,
      type: lines[0].type,
      name: source.entry.counterparty ?? "",
      description: source.entry.description,
      amount: format.input(fromUnits(source.total)),
      currency: source.entry.currency,
      categoryId: lines.length === 1 ? lines[0].categoryId : "",
      splits: lines.length > 1 ? lines.map(({ categoryId, amount }) => ({ categoryId, amount })) : [],
      accountId: account?.accountId ?? defaults.accountId,
      nextDate: addMonths(source.entry.date, 1),
    };
  }

  return (
    <RouteDialog title="Add recurring" description="A bill, subscription or income that repeats." closeHref="/recurring">
      <RecurringForm inDialog defaults={defaults} accounts={accounts} currencies={currencies} payees={payees} />
    </RouteDialog>
  );
}
