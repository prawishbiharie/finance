import "server-only";

import { and, eq, ne } from "drizzle-orm";
import type { z } from "zod";

import { financeGoal } from "@/db/schema/ledger";
import { accountKinds } from "@/lib/accounts";
import { fromUnits } from "@/lib/money";
import type { goalSchema } from "@/lib/schemas";
import { change } from "@/server/audit";

import { FinanceError, loadAccount, units } from "./core";

export async function saveGoal(workspaceId: string, input: z.output<typeof goalSchema>, id?: string) {
  return change(id ? "goal.edit" : "goal.add", async (tx) => {
    let currency = input.currency;
    if (input.accountId) {
      const [other] = await tx
        .select({ id: financeGoal.id, name: financeGoal.name })
        .from(financeGoal)
        .where(and(eq(financeGoal.workspaceId, workspaceId), eq(financeGoal.accountId, input.accountId), id ? ne(financeGoal.id, id) : undefined))
        .limit(1);
      // Two goals on one account would both claim the same money.
      if (other) throw new FinanceError(`“${other.name}” already follows that account. Pick another, or update this amount by hand.`);
      const [before] = id
        ? await tx.select({ accountId: financeGoal.accountId }).from(financeGoal).where(and(eq(financeGoal.id, id), eq(financeGoal.workspaceId, workspaceId)))
        : [];
      const account = await loadAccount(tx, workspaceId, input.accountId, { keep: [before?.accountId] });
      if (accountKinds[account.kind].group !== "money" || account.type !== "asset") {
        throw new FinanceError("Link a bank, cash, savings or investment account.");
      }
      currency = account.currency!;
    }
    const values = {
      name: input.name,
      targetAmount: fromUnits(units(input.targetAmount, currency ?? undefined)!),
      currency,
      targetDate: input.targetDate || null,
      accountId: input.accountId || null,
      savedAmount: input.accountId ? "0" : fromUnits(units(input.savedAmount, currency ?? undefined) ?? 0n),
    };
    if (id) {
      const updated = await tx
        .update(financeGoal)
        .set(values)
        .where(and(eq(financeGoal.id, id), eq(financeGoal.workspaceId, workspaceId)))
        .returning({ id: financeGoal.id });
      if (updated.length === 0) throw new FinanceError("That goal does not exist.");
      return id;
    }
    const [created] = await tx.insert(financeGoal).values({ workspaceId, ...values }).returning({ id: financeGoal.id });
    return created.id;
  });
}

export async function deleteGoal(workspaceId: string, id: string) {
  await change("goal.delete", (tx) => tx.delete(financeGoal).where(and(eq(financeGoal.id, id), eq(financeGoal.workspaceId, workspaceId))));
}
