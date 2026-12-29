import "server-only";

import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { financeBudget } from "@/db/schema/ledger";
import { accountKinds } from "@/lib/accounts";
import { addMonths, formatMonth, monthStart } from "@/lib/dates";
import { fromUnits } from "@/lib/money";
import type { budgetSchema, copyBudgetSchema } from "@/lib/schemas";
import { change, nameChange } from "@/server/audit";

import { FinanceError, loadAccount, units } from "./core";
import { getSettings } from "./settings";

/** Sets (or with an empty amount removes) one category's budget for a month. */
export async function setBudget(workspaceId: string, input: z.output<typeof budgetSchema>) {
  const month = monthStart(input.month);
  const baseCurrency = (await getSettings(workspaceId))?.baseCurrency;
  await change("budget.edit", async (tx) => {
    const category = await loadAccount(tx, workspaceId, input.categoryId, { allowArchived: true });
    if (accountKinds[category.kind].group !== "category") throw new FinanceError("Budgets are set per category.");
    const where = and(
      eq(financeBudget.workspaceId, workspaceId),
      eq(financeBudget.categoryId, category.id),
      eq(financeBudget.month, month),
    );
    const amount = units(input.amount, baseCurrency) ?? 0n;
    if (amount === 0n) {
      await tx.delete(financeBudget).where(where);
      return;
    }
    await tx
      .insert(financeBudget)
      .values({ workspaceId, categoryId: category.id, month, amount: fromUnits(amount) })
      .onConflictDoUpdate({
        target: [financeBudget.workspaceId, financeBudget.categoryId, financeBudget.month],
        set: { amount: fromUnits(amount) },
      });
  });
}

/** Copies last month's budget into `month` for categories that have none yet. Returns how many. */
export async function copyBudget(workspaceId: string, input: z.output<typeof copyBudgetSchema>) {
  const month = monthStart(input.month);
  const previous = addMonths(month, -1);
  return change("budget.copy", async (tx) => {
    await nameChange(tx, "budget.copy", { what: formatMonth(month) });
    const rows = await tx
      .select({ categoryId: financeBudget.categoryId, amount: financeBudget.amount })
      .from(financeBudget)
      .where(and(eq(financeBudget.workspaceId, workspaceId), eq(financeBudget.month, previous)));
    if (rows.length === 0) throw new FinanceError("There is no budget for last month to copy.");
    const inserted = await tx
      .insert(financeBudget)
      .values(rows.map((row) => ({ workspaceId, categoryId: row.categoryId, month, amount: row.amount })))
      .onConflictDoNothing()
      .returning({ categoryId: financeBudget.categoryId });
    return inserted.length;
  });
}
