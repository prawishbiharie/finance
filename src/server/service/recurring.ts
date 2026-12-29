import "server-only";

import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { financeEntry, financeRecurring } from "@/db/schema/ledger";
import { accountKinds } from "@/lib/accounts";
import { currentFormat } from "@/lib/format";
import { fromUnits } from "@/lib/money";
import { frequencies, hasEnded, nextOccurrence } from "@/lib/recurring";
import type { occurrenceSchema, recurringSchema, skipOccurrenceSchema } from "@/lib/schemas";
import { splitFor } from "@/lib/splits";
import { change } from "@/server/audit";

import { FinanceError, loadAccount, refuseFutureDate, type Tx, units } from "./core";
import { categoryLines, writeFlow } from "./write-flow";

async function loadRecurring(tx: Tx, workspaceId: string, id: string, { lock = false } = {}) {
  const query = tx
    .select()
    .from(financeRecurring)
    .where(and(eq(financeRecurring.id, id), eq(financeRecurring.workspaceId, workspaceId)));
  const [recurring] = lock ? await query.for("update") : await query;
  if (!recurring) throw new FinanceError("That recurring item does not exist.");
  return recurring;
}

/** The columns that say how much it is and on which categories. */
function amountColumns({ amount, lines }: Awaited<ReturnType<typeof categoryLines>>) {
  return {
    amount: fromUnits(amount),
    categoryId: lines[0].category.id,
    splits: lines.length > 1 ? lines.map((line) => ({ categoryId: line.category.id, amount: fromUnits(line.amount) })) : null,
  };
}

/** Creates or (with `id`) updates a recurring item. */
export async function saveRecurring(workspaceId: string, input: z.output<typeof recurringSchema>, id?: string) {
  return change(id ? "recurring.edit" : "recurring.add", async (tx) => {
    const existing = id ? await loadRecurring(tx, workspaceId, id, { lock: true }) : undefined;
    const kept = [existing?.categoryId, ...(existing?.splits ?? []).map((line) => line.categoryId)];
    const categories = await categoryLines(tx, workspaceId, input, kept);
    if (categories.lines.some((line) => line.category.kind !== input.type)) {
      throw new FinanceError(`Choose ${input.type === "expense" ? "an expense" : "an income"} category.`);
    }
    if (input.accountId) {
      const account = await loadAccount(tx, workspaceId, input.accountId, { keep: [existing?.accountId] });
      if (accountKinds[account.kind].group !== "money") throw new FinanceError("Choose one of your money accounts.");
    }
    // "The 31st" waits on the 28th in February: saving that date again must not make it the 28th.
    const sameDay =
      existing?.nextDate === input.nextDate && Boolean(frequencies[existing.frequency].months && frequencies[input.frequency].months);
    const values = {
      type: input.type,
      name: input.name,
      description: input.description || null,
      ...amountColumns(categories),
      accountId: input.accountId || null,
      currency: input.currency,
      frequency: input.frequency,
      nextDate: input.nextDate,
      anchorDay: sameDay ? existing!.anchorDay : Number(input.nextDate.slice(8, 10)),
      endDate: input.endDate || null,
    };
    if (id) {
      await tx.update(financeRecurring).set(values).where(eq(financeRecurring.id, id));
      return id;
    }
    const [created] = await tx.insert(financeRecurring).values({ workspaceId, ...values }).returning({ id: financeRecurring.id });
    return created.id;
  });
}

/** Changes only what is expected from now on; what was recorded stays. */
export async function setRecurringAmount(workspaceId: string, id: string, amount: string) {
  await change("recurring.edit", async (tx) => {
    const recurring = await loadRecurring(tx, workspaceId, id, { lock: true });
    const value = units(amount, recurring.currency);
    if (currentFormat().amountError(amount, recurring.currency) || !value || value <= 0n) throw new FinanceError("Enter an amount above zero.");
    const splits = recurring.splits && splitFor(recurring.splits, value);
    if (recurring.splits && !splits) throw new FinanceError("Its other categories already come to more than that. Edit the split instead.");
    await tx.update(financeRecurring).set({ amount: fromUnits(value), splits }).where(eq(financeRecurring.id, id));
  });
}

/** Deletes the schedule; transactions recorded for it stay. */
export async function deleteRecurring(workspaceId: string, id: string) {
  await change("recurring.delete", (tx) => tx.delete(financeRecurring).where(and(eq(financeRecurring.id, id), eq(financeRecurring.workspaceId, workspaceId))));
}

/**
 * Records the next occurrence as a transaction (paid now, or an open bill or invoice due on the
 * occurrence date) and moves the schedule on, in one transaction.
 */
export async function recordOccurrence(workspaceId: string, input: z.output<typeof occurrenceSchema>) {
  if (input.settled) await refuseFutureDate(workspaceId, input.date);
  return change("recurring.record", async (tx) => {
    const recurring = await loadRecurring(tx, workspaceId, input.recurringId, { lock: true });
    if (recurring.nextDate !== input.occurrence) throw new FinanceError("This occurrence is already recorded.");
    if (recurring.currency !== input.currency) throw new FinanceError("This recurring item was changed in the meantime. Open it again.");
    if (hasEnded(recurring)) throw new FinanceError("This recurring item has ended. Change its end date to record more.");
    const entryId = await writeFlow(
      tx,
      workspaceId,
      {
        type: recurring.type,
        amount: input.amount,
        currency: recurring.currency,
        date: input.settled ? input.date : input.occurrence,
        description: recurring.description || recurring.name,
        counterparty: recurring.name,
        categoryId: input.categoryId,
        splits: input.splits,
        settled: input.settled,
        accountId: input.accountId,
        accountAmount: input.accountAmount,
        inOpening: input.inOpening,
        dueDate: input.settled ? "" : input.occurrence,
        reference: "",
        notes: "",
        fileIds: [],
        tagIds: [],
      },
      undefined,
      { id: recurring.id, occurrence: input.occurrence },
    );
    await tx
      .update(financeRecurring)
      .set({
        nextDate: nextOccurrence(recurring.nextDate, recurring.frequency, recurring.anchorDay),
        ...(input.updateAmount ? amountColumns(await categoryLines(tx, workspaceId, input, [])) : {}),
      })
      .where(eq(financeRecurring.id, recurring.id));
    return entryId;
  });
}

/** Skips the next occurrence without recording anything. */
export async function skipOccurrence(workspaceId: string, input: z.output<typeof skipOccurrenceSchema>) {
  await change("recurring.skip", async (tx) => {
    const recurring = await loadRecurring(tx, workspaceId, input.recurringId, { lock: true });
    if (recurring.nextDate !== input.occurrence) throw new FinanceError("This occurrence is already recorded.");
    await tx
      .update(financeRecurring)
      .set({ nextDate: nextOccurrence(recurring.nextDate, recurring.frequency, recurring.anchorDay) })
      .where(eq(financeRecurring.id, recurring.id));
  });
}

/** Makes a skipped occurrence the next one again, as long as nothing happened since. */
export async function undoSkip(workspaceId: string, input: z.output<typeof skipOccurrenceSchema>) {
  await change("recurring.unskip", async (tx) => {
    const recurring = await loadRecurring(tx, workspaceId, input.recurringId, { lock: true });
    const [recorded] = await tx
      .select({ id: financeEntry.id })
      .from(financeEntry)
      .where(and(eq(financeEntry.recurringId, recurring.id), eq(financeEntry.occurrence, input.occurrence)))
      .limit(1);
    if (recorded || nextOccurrence(input.occurrence, recurring.frequency, recurring.anchorDay) !== recurring.nextDate) {
      throw new FinanceError("This recurring item was changed in the meantime, so the skip can't be undone.");
    }
    await tx.update(financeRecurring).set({ nextDate: input.occurrence }).where(eq(financeRecurring.id, recurring.id));
  });
}
