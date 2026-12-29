import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeBudget, type FlowType } from "@/db/schema/ledger";
import { categoryIcon } from "@/lib/accounts";
import { type IsoDate, monthRange } from "@/lib/dates";
import { toUnits } from "@/lib/money";

import { flows } from "./flows";
import { type Rates, unitsInBase } from "./rates";

export type BudgetLine = {
  categoryId: string;
  name: string;
  icon: string;
  type: FlowType;
  archived: boolean;
  /** Planned, in the base currency; null when not set. */
  budget: bigint | null;
  /** Actual in the base currency (other currencies converted at the rate of each transaction's day). */
  actual: bigint;
};

/** Every income and expense category with its budget and actual for one month. */
export async function budgetMonth(workspaceId: string, month: IsoDate, baseCurrency: string, rates: Rates) {
  const { start, end } = monthRange(month);
  const [categories, budgets, actuals] = await Promise.all([
    db
      .select()
      .from(financeAccount)
      .where(and(eq(financeAccount.workspaceId, workspaceId), inArray(financeAccount.kind, ["income", "expense"])))
      .orderBy(asc(financeAccount.name)),
    db
      .select()
      .from(financeBudget)
      .where(and(eq(financeBudget.workspaceId, workspaceId), eq(financeBudget.month, start))),
    flows(workspaceId, start, end),
  ]);
  const planned = new Map(budgets.map((b) => [b.categoryId, toUnits(b.amount)]));
  const actual = new Map<string, bigint>();
  const missing = new Set<string>();
  for (const c of actuals.categories) {
    const units = unitsInBase(c.units, c.currency, baseCurrency, rates);
    if (units === undefined) missing.add(c.currency);
    else actual.set(c.accountId, (actual.get(c.accountId) ?? 0n) + units);
  }
  const lines: BudgetLine[] = categories
    .map((c) => ({
      categoryId: c.id,
      name: c.name,
      icon: categoryIcon(c.icon, c.kind),
      type: c.kind as FlowType,
      archived: Boolean(c.archivedAt),
      budget: planned.get(c.id) ?? null,
      actual: actual.get(c.id) ?? 0n,
    }))
    // Archived categories only while they still matter this month.
    .filter((line) => !line.archived || line.budget !== null || line.actual !== 0n);
  return { start, end, lines, missing: [...missing] };
}

/** One category's planned amount for a month, in the base currency; null when none is set. */
export async function budgetFor(workspaceId: string, categoryId: string, month: IsoDate) {
  const [row] = await db
    .select({ amount: financeBudget.amount })
    .from(financeBudget)
    .where(and(eq(financeBudget.workspaceId, workspaceId), eq(financeBudget.categoryId, categoryId), eq(financeBudget.month, month)));
  return row ? toUnits(row.amount) : null;
}
