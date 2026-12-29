import "server-only";

import { and, eq } from "drizzle-orm";

import { type AccountKind, financeAccount, financeEntry } from "@/db/schema/ledger";
import { today } from "@/lib/dates";
import { currentFormat } from "@/lib/format";
import { type EntryDraft, type LedgerAccount, LedgerError } from "@/lib/ledger";
import { parseAmount } from "@/lib/money";
import type { Tx } from "@/server/audit";

import { getSettings } from "./settings";

/**
 * All finance writes. Every function takes the open workspace's id, checks ownership of
 * whatever it touches and runs in one `change()`: a transaction with its name in the audit log.
 * Expected problems throw `FinanceError` (shown to the user); anything else is a bug.
 */
export class FinanceError extends Error {}

export type { Tx };

/** A typed amount as units; refused when it has more decimals than `currency`. */
export function units(value: string | undefined, currency?: string) {
  if (!value) return undefined;
  const parsed = parseAmount(value, currency);
  if (parsed === null) throw new FinanceError(`${value}: ${currentFormat().amountError(value, currency)}`);
  return parsed;
}

export function isUniqueViolation(error: unknown) {
  const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
}

/** Ledger rule violations become user-facing errors. */
export function draft(build: () => EntryDraft) {
  try {
    return build();
  } catch (error) {
    if (error instanceof LedgerError) throw new FinanceError(error.message);
    throw error;
  }
}

/** One of the user's accounts. An archived one can't be chosen, unless it is in `keep`: chosen before. */
export async function loadAccount(
  tx: Tx,
  workspaceId: string,
  id: string | undefined,
  { allowArchived = false, keep = [] }: { allowArchived?: boolean; keep?: (string | null | undefined)[] } = {},
) {
  if (!id) throw new FinanceError("Choose an account.");
  const [account] = await tx
    .select()
    .from(financeAccount)
    .where(and(eq(financeAccount.id, id), eq(financeAccount.workspaceId, workspaceId)));
  if (!account) throw new FinanceError("That account does not exist.");
  if (account.archivedAt && !allowArchived && !keep.includes(account.id)) throw new FinanceError(`${account.name} is archived.`);
  return account satisfies LedgerAccount;
}

export async function systemAccount(tx: Tx, workspaceId: string, kind: Extract<AccountKind, "payable" | "receivable" | "equity">) {
  const [account] = await tx
    .select()
    .from(financeAccount)
    .where(and(eq(financeAccount.workspaceId, workspaceId), eq(financeAccount.kind, kind), eq(financeAccount.system, true)));
  if (!account) throw new FinanceError("Finance is not set up yet.");
  return account;
}

export async function loadEntry(tx: Tx, workspaceId: string, id: string, { lock = false } = {}) {
  const query = tx
    .select()
    .from(financeEntry)
    .where(and(eq(financeEntry.id, id), eq(financeEntry.workspaceId, workspaceId)));
  const [entry] = lock ? await query.for("update") : await query;
  if (!entry) throw new FinanceError("That transaction does not exist.");
  return entry;
}

/** Money that has moved can't be dated after today; a bill or invoice still to be paid can. */
export async function refuseFutureDate(workspaceId: string, date: string) {
  const settings = await getSettings(workspaceId);
  if (settings && date > today(settings.timeZone)) {
    throw new FinanceError("That date is in the future. For something still to come, record a bill or invoice.");
  }
}
