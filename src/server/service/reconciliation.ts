import "server-only";

import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { financeAccount, financeEntry, financePosting, financeReconciliation } from "@/db/schema/ledger";
import { accountKinds, displaySign } from "@/lib/accounts";
import { currentFormat } from "@/lib/format";
import { fromUnits, parseAmount, toUnits } from "@/lib/money";
import { expectedBalance } from "@/lib/reconcile";
import type { reconcileSchema } from "@/lib/schemas";
import { change } from "@/server/audit";

import { FinanceError, refuseFutureDate } from "./core";

/** Saves that an account agrees with its statement on a date. Refused while it doesn't. */
export async function saveReconciliation(workspaceId: string, input: z.output<typeof reconcileSchema>) {
  await refuseFutureDate(workspaceId, input.date);
  return change("reconciliation.add", async (tx) => {
    // Locked, so the account's currency and history are checked and saved as one.
    const [account] = await tx
      .select()
      .from(financeAccount)
      .where(and(eq(financeAccount.id, input.accountId), eq(financeAccount.workspaceId, workspaceId)))
      .for("update");
    if (!account || accountKinds[account.kind].group !== "money") throw new FinanceError("That account does not exist.");
    const currency = account.currency!;
    const invalid = currentFormat().amountError(input.balance, currency);
    if (invalid) throw new FinanceError(invalid);
    const balance = parseAmount(input.balance, currency)! * displaySign(account.type);

    const lines = await tx
      .select({ entryId: financeEntry.id, kind: financeEntry.kind, date: financeEntry.date, amount: financePosting.amount })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .where(and(eq(financePosting.workspaceId, workspaceId), eq(financePosting.accountId, account.id)));
    // Only a real transaction of this account can still be on its way to the bank.
    const asked = new Set(input.pendingEntryIds);
    const pendingEntryIds = [
      ...new Set(
        lines.filter((line) => asked.has(line.entryId) && line.kind !== "opening" && line.date <= input.date).map((line) => line.entryId),
      ),
    ];
    const expected = expectedBalance(
      lines.map((line) => ({ ...line, amount: toUnits(line.amount) })),
      input.date,
      pendingEntryIds,
    );
    if (expected !== balance) {
      const off = expected > balance ? expected - balance : balance - expected;
      throw new FinanceError(`The statement and the app are still ${currentFormat().money(off, currency)} apart.`);
    }

    const values = { balance: fromUnits(balance), pendingEntryIds, createdAt: new Date() };
    const [row] = await tx
      .insert(financeReconciliation)
      .values({ workspaceId, accountId: account.id, date: input.date, ...values })
      .onConflictDoUpdate({ target: [financeReconciliation.accountId, financeReconciliation.date], set: values })
      .returning({ id: financeReconciliation.id });
    return row.id;
  });
}

export async function deleteReconciliation(workspaceId: string, id: string) {
  const [row] = await change("reconciliation.delete", (tx) =>
    tx
      .delete(financeReconciliation)
      .where(and(eq(financeReconciliation.id, id), eq(financeReconciliation.workspaceId, workspaceId)))
      .returning({ id: financeReconciliation.id }),
  );
  if (!row) throw new FinanceError("That reconciliation does not exist.");
}
