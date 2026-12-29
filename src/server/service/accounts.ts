import "server-only";

import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";

import type { db } from "@/db";
import { type AccountKind, financeAccount, financeGoal, financePosting, financeRecurring } from "@/db/schema/ledger";
import { type AccountDetails, detailsOf, kindChoices } from "@/lib/account-details";
import { accountKinds, nextCategoryColor } from "@/lib/accounts";
import { today } from "@/lib/dates";
import { buildOpeningBalance } from "@/lib/ledger";
import { fromUnits, toInputValue } from "@/lib/money";
import type { accountSchema, updateAccountSchema } from "@/lib/schemas";
import { change, derived, nameChange } from "@/server/audit";

import { draft, FinanceError, isUniqueViolation, loadAccount, loadEntry, refuseFutureDate, systemAccount, units } from "./core";
import { getSettings } from "./settings";
import { accountsOf, syncOpenings, writeEntry } from "./write-entry";

/** Changes the day an account held its stated balance. */
export async function setOpeningDate(workspaceId: string, entryId: string, date: string) {
  await refuseFutureDate(workspaceId, date);
  await change("account.opening", async (tx) => {
    const entry = await loadEntry(tx, workspaceId, entryId);
    if (entry.kind !== "opening") throw new FinanceError("That opening balance does not exist.");
    const touched = await accountsOf(tx, [entryId]);
    await tx
      .update(financeAccount)
      .set({ balanceDate: date })
      .where(and(eq(financeAccount.workspaceId, workspaceId), inArray(financeAccount.id, touched), eq(financeAccount.system, false)));
    await syncOpenings(tx, workspaceId, touched);
  });
}

/** Names differing only in capitals are the same name to a person. See `sameName` for what currency does. */
async function refuseTakenName(executor: Pick<typeof db, "select">, workspaceId: string, name: string, currency: string | null, exceptId?: string) {
  const [taken] = await executor
    .select({ name: financeAccount.name })
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.workspaceId, workspaceId),
        sql`lower(${financeAccount.name}) = lower(${name})`,
        currency ? or(isNull(financeAccount.currency), eq(financeAccount.currency, currency)) : undefined,
        exceptId ? ne(financeAccount.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (taken) throw new FinanceError(`You already have an account or category named "${taken.name}".`);
}

export async function createAccount(workspaceId: string, input: z.output<typeof accountSchema>) {
  const kind = input.kind as AccountKind;
  const meta = accountKinds[kind];
  if (meta.group === "system") throw new FinanceError("That account type is managed by the app.");
  const settings = await getSettings(workspaceId);
  if (!settings) throw new FinanceError("Finance is not set up yet.");
  const openingDate = input.openingDate || today(settings.timeZone);
  if (openingDate > today(settings.timeZone)) throw new FinanceError("The balance date can't be in the future.");

  try {
    return await change(meta.group === "category" ? "category.add" : "account.add", async (tx) => {
      const color =
        kind === "expense" || kind === "income"
          ? nextCategoryColor(
              kind,
              (
                await tx
                  .select({ color: financeAccount.color })
                  .from(financeAccount)
                  .where(and(eq(financeAccount.workspaceId, workspaceId), eq(financeAccount.kind, kind)))
              ).map((row) => row.color),
            )
          : null;
      // One account, or one per currency when the bank holds it in several.
      const parts = [
        { currency: input.currency, openingBalance: input.openingBalance, accountNumber: input.details?.accountNumber },
        ...(meta.group === "money" ? (input.others ?? []) : []),
      ];
      if (new Set(parts.map((part) => part.currency)).size !== parts.length) throw new FinanceError("Each currency can be added once.");
      // "Republic Bank Checking" reads better than "Republic Bank Bank account".
      const base = input.name || `${input.details?.institution} ${kind === "bank" ? "Checking" : meta.label}`;
      const ids: string[] = [];
      for (const [index, part] of parts.entries()) {
        const name = base;
        const balance = meta.group === "money" ? (units(part.openingBalance, part.currency) ?? 0n) : 0n;
        await refuseTakenName(tx, workspaceId, name, meta.group === "money" ? part.currency! : null);
        const [account] = await tx
          .insert(financeAccount)
          .values({
            workspaceId,
            name,
            kind,
            type: meta.type,
            currency: meta.group === "money" ? part.currency! : null,
            icon: meta.group === "category" ? (input.icon ?? null) : null,
            color,
            details: meta.group === "money" ? keptDetails(kind, part.currency!, {
              ...input.details,
              accountNumber: part.accountNumber,
              // An amount in the first currency; it would mean something else in the others.
              lowBalance: index === 0 ? input.details?.lowBalance : undefined,
            }) : null,
            // A balance that was typed in (zero too) is a statement about that day.
            ...(meta.group === "money" && part.openingBalance?.trim()
              ? { statedBalance: fromUnits(meta.type === "liability" ? -balance : balance), balanceDate: openingDate }
              : {}),
          })
          .returning();
        if (balance !== 0n) {
          const equity = await systemAccount(tx, workspaceId, "equity");
          const entryDraft = draft(() => buildOpeningBalance({ account, equity, balance }));
          await derived(tx, () => writeEntry(tx, workspaceId, { date: openingDate, description: `Opening balance: ${account.name}` }, entryDraft));
        }
        ids.push(account.id);
      }
      return ids[0];
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new FinanceError(`You already have an account named "${input.name || input.details?.institution}".`);
    throw error;
  }
}

const amountDetails = ["creditLimit", "lowBalance", "originalAmount", "monthlyPayment"];
const percentDetails = ["interestRate", "cardFee"];

/**
 * Only the facts this kind of account has, and only the ones filled in. Amounts are read as amounts
 * in the account's currency, so "1,500" is refused rather than read as 1.5. They and percentages are
 * kept with a point, however they were typed.
 */
function keptDetails(kind: AccountKind, currency: string, details: AccountDetails | undefined): AccountDetails | null {
  const kept = Object.fromEntries(
    detailsOf(kind).flatMap((key) => {
      const value = details?.[key]?.trim();
      if (!value) return [];
      if (amountDetails.includes(key)) return [[key, toInputValue(units(value, currency)!)]];
      return [[key, percentDetails.includes(key) ? value.replace(",", ".") : value]];
    }),
  ) as AccountDetails;
  return Object.keys(kept).length ? kept : null;
}

/** A money account's name, type (bank or savings, credit or prepaid card) and details. */
export async function updateAccount(workspaceId: string, input: z.output<typeof updateAccountSchema>) {
  const kind = input.kind as AccountKind;
  try {
    await change("account.edit", async (tx) => {
      const account = await loadAccount(tx, workspaceId, input.id, { allowArchived: true });
      if (account.system || accountKinds[account.kind].group !== "money") throw new FinanceError("That account does not exist.");
      if (!kindChoices(account.kind).includes(kind)) throw new FinanceError("The type can't be changed to that.");
      const { type } = accountKinds[kind];
      if (type === "liability" && account.type !== type) {
        const [goal] = await tx.select({ id: financeGoal.id }).from(financeGoal).where(eq(financeGoal.accountId, account.id)).limit(1);
        if (goal) throw new FinanceError("A goal saves into this account. Change the goal first.");
      }
      await refuseTakenName(tx, workspaceId, input.name, account.currency, account.id);
      await tx
        .update(financeAccount)
        .set({ name: input.name, kind, type, details: keptDetails(kind, account.currency!, input.details) })
        .where(eq(financeAccount.id, account.id));
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new FinanceError(`You already have an account named "${input.name}".`);
    throw error;
  }
}

export async function renameAccount(workspaceId: string, id: string, name: string, icon?: string, color?: number) {
  try {
    await change("account.edit", async (tx) => {
      const account = await loadAccount(tx, workspaceId, id, { allowArchived: true });
      if (accountKinds[account.kind].group === "category") await nameChange(tx, "category.edit");
      await refuseTakenName(tx, workspaceId, name, account.currency, id);
      await tx
        .update(financeAccount)
        .set({ name, ...(icon ? { icon } : {}), ...(color ? { color } : {}) })
        .where(eq(financeAccount.id, account.id));
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new FinanceError(`You already have an account named "${name}".`);
    throw error;
  }
}

/** Archived accounts disappear from pickers but keep their history. */
export async function setAccountArchived(workspaceId: string, id: string, archived: boolean) {
  await change(archived ? "account.archive" : "account.unarchive", async (tx) => {
    const account = await loadAccount(tx, workspaceId, id, { allowArchived: true });
    if (account.system) throw new FinanceError("That account cannot be archived.");
    if (accountKinds[account.kind].group === "category") await nameChange(tx, archived ? "category.archive" : "category.unarchive");
    await tx.update(financeAccount).set({ archivedAt: archived ? new Date() : null }).where(eq(financeAccount.id, account.id));
  });
}

/** Only accounts without any transactions can be deleted; archive the others. */
export async function deleteAccount(workspaceId: string, id: string) {
  await change("account.delete", async (tx) => {
    const account = await loadAccount(tx, workspaceId, id, { allowArchived: true });
    if (account.system) throw new FinanceError("This account is managed by the app.");
    if (accountKinds[account.kind].group === "category") await nameChange(tx, "category.delete");
    const [used] = await tx
      .select({ id: financePosting.id })
      .from(financePosting)
      .where(eq(financePosting.accountId, id))
      .limit(1);
    if (used) throw new FinanceError("This account has transactions. Archive it instead.");
    const [planned] = await tx
      .select({ id: financeRecurring.id })
      .from(financeRecurring)
      .where(or(eq(financeRecurring.categoryId, id), eq(financeRecurring.accountId, id), sql`${financeRecurring.splits} @> ${JSON.stringify([{ categoryId: id }])}::jsonb`))
      .limit(1);
    if (planned) {
      throw new FinanceError(`A recurring item uses this ${accountKinds[account.kind].group === "category" ? "category" : "account"}. Change or delete it first.`);
    }
    await tx.delete(financeAccount).where(eq(financeAccount.id, id));
  });
}
