"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import type { ActionResult } from "@/lib/action";
import { GETTING_STARTED_COOKIE, withDismissed } from "@/lib/getting-started";
import { logger } from "@/lib/logger";
import { getSession } from "@/lib/session";
import {
  accountSchema,
  updateAccountSchema,
  type UpdateAccountInput,
  applyRuleSchema,
  bulkCategorySchema,
  bulkDeleteSchema,
  bulkTagSchema,
  budgetSchema,
  copyBudgetSchema,
  currencySchema,
  workspaceSchema,
  type WorkspaceInput,
  flowSchema,
  goalSchema,
  importPreviewSchema,
  importSchema,
  noticeSchema,
  hideNoticeSchema,
  showNoticeSchema,
  occurrenceSchema,
  payeeSchema,
  payeeDetailsSchema,
  type PayeeDetailsInput,
  type PayeeInput,
  openingDateSchema,
  rateSchema,
  reconcileSchema,
  recurringAmountSchema,
  type ReconcileInput,
  recurringSchema,
  renameAccountSchema,
  renamePayeeSchema,
  ruleOrderSchema,
  ruleEnabledSchema,
  ruleSchema,
  type RuleInput,
  settleSchema,
  skipOccurrenceSchema,
  tagSchema,
  transferSchema,
  type AccountInput,
  type BudgetInput,
  type FlowInput,
  type GoalInput,
  type ImportInput,
  type ImportPreviewInput,
  type NoticeInput,
  type OccurrenceInput,
  type RateInput,
  type RecurringInput,
  type RenamePayeeInput,
  type SettingsInput,
  type SettleInput,
  type TagInput,
  type TransferInput,
} from "@/lib/schemas";
import { addDays, today } from "@/lib/dates";
import { isCurrency } from "@/lib/money";
import type { Role } from "@/lib/workspaces";
import { asActor } from "@/server/audit";
import * as baseCurrency from "@/server/base-currency";
import { withFormat } from "@/server/format";
import { syncRates, syncRatesQuietly } from "@/server/rate-sync";
import * as service from "@/server/service";
import { workspaceFor, WorkspaceError } from "@/server/workspaces";

/*
 * Server Actions are public POST endpoints: each one checks the session, the open workspace and what
 * the person may do there, and parses its input again before calling the service, which checks
 * that every record it touches is in that workspace.
 */

async function run<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  handler: (workspaceId: string, data: z.output<S>, person: { id: string }) => Promise<T>,
  needed: Role = "editor",
): Promise<ActionResult<T>> {
  type Result = ActionResult<T>;
  const session = await getSession();
  if (!session) return { ok: false, error: "You need to be signed in." } as Result;

  try {
    const { id } = await workspaceFor(session.user.id, needed);
    return await withFormat(session.user, async () => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." } as Result;
      }
      // The audit log says which of the workspace's people it was.
      const data = await asActor(session.user, () => handler(id, parsed.data, session.user));
      // Balances and totals show up on nearly every page, so refresh them all.
      revalidatePath("/", "layout");
      return (data === undefined ? { ok: true } : { ok: true, data }) as Result;
    });
  } catch (error) {
    if (error instanceof service.FinanceError || error instanceof WorkspaceError) return { ok: false, error: error.message } as Result;
    logger.error({ err: error }, "finance action failed");
    return { ok: false, error: "Something went wrong. Try again." } as Result;
  }
}

const id = z.string().min(1);
const withId = z.object({ id });

/* Bulk editing */

export async function bulkSetCategory(input: z.input<typeof bulkCategorySchema>) {
  return run(bulkCategorySchema, input, service.bulkSetCategory);
}

export async function bulkTag(input: z.input<typeof bulkTagSchema>) {
  return run(bulkTagSchema, input, service.bulkTag);
}

export async function bulkDelete(input: z.input<typeof bulkDeleteSchema>) {
  return run(bulkDeleteSchema, input, service.bulkDelete);
}

export async function applyRuleToPast(input: z.input<typeof applyRuleSchema>) {
  return run(applyRuleSchema, input, service.applyRuleToPast);
}

/** Puts back what one event of the audit log deleted. */
export async function restoreDeleted(event: number) {
  return run(z.object({ event: z.int().positive() }), { event }, (workspaceId, data) => service.restoreDeleted(workspaceId, data.event));
}

/* Reconciliation */

export async function saveReconciliation(input: ReconcileInput) {
  return run(reconcileSchema, input, service.saveReconciliation);
}

export async function deleteReconciliation(id: string) {
  return run(withId, { id }, (workspaceId, data) => service.deleteReconciliation(workspaceId, data.id));
}

/* Settings */

type BaseCurrencyInput = Pick<SettingsInput, "baseCurrency">;

/** What a new base currency would convert (budgets, rule amounts), to ask about it first. */
export async function previewBaseCurrency(input: BaseCurrencyInput): Promise<ActionResult<Awaited<ReturnType<typeof baseCurrency.previewBaseCurrency>>>> {
  return run(currencySchema, input, baseCurrency.previewBaseCurrency, "owner");
}

export async function updateBaseCurrency(input: BaseCurrencyInput) {
  return run(currencySchema, input, baseCurrency.updateBaseCurrency, "owner");
}

export async function updateWorkspace(input: WorkspaceInput) {
  return run(workspaceSchema, input, service.updateWorkspace, "owner");
}

/** Snoozing and dismissing are personal: kept for who is signed in, so anyone who can view may. */
export async function hideNotice(key: string, days: 1 | 7 | null) {
  return run(
    hideNoticeSchema,
    { key, days },
    async (workspaceId, data, person) => {
      const settings = await service.getSettings(workspaceId);
      const until = data.days === null ? null : addDays(today(settings!.timeZone), data.days);
      await service.hideNotice(workspaceId, person.id, data.key, until);
    },
    "viewer",
  );
}

export async function showNotice(key: string) {
  return run(showNoticeSchema, { key }, (workspaceId, data, person) => service.showNotice(workspaceId, person.id, data.key), "viewer");
}

/** Personal as well: what the others in the workspace see stays as they set it. */
export async function updateNoticeSettings(input: NoticeInput) {
  return run(noticeSchema, input, (_, data, person) => service.updateNoticeSettings(person.id, data), "viewer");
}

/** Hides or brings back a workspace's getting-started list on this browser (a cookie; only a preference). */
export async function setGettingStartedHidden(hidden: boolean) {
  return run(
    z.object({}),
    {},
    async (workspaceId) => {
      const store = await cookies();
      store.set(GETTING_STARTED_COOKIE, withDismissed(store.get(GETTING_STARTED_COOKIE)?.value, workspaceId, hidden === true), {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
      });
    },
    "viewer",
  );
}

/* Transactions */

export async function saveFlow(input: FlowInput, entryId?: string): Promise<ActionResult<string>> {
  return run(flowSchema, input, (workspaceId, data) => service.recordFlow(workspaceId, data, entryId || undefined));
}

export async function saveTransfer(input: TransferInput, entryId?: string): Promise<ActionResult<string>> {
  return run(transferSchema, input, (workspaceId, data) => service.recordTransfer(workspaceId, data, entryId || undefined));
}

export async function settleDocument(input: SettleInput): Promise<ActionResult<string>> {
  return run(settleSchema, input, service.settleDocument);
}

export async function deleteEntry(entryId: string) {
  return run(withId, { id: entryId }, (workspaceId, data) => service.deleteEntry(workspaceId, data.id));
}

export async function deleteDocument(documentId: string) {
  return run(withId, { id: documentId }, (workspaceId, data) => service.deleteDocument(workspaceId, data.id));
}

/* Attachments */

export async function addAttachments(entryId: string, fileIds: string[]) {
  return run(z.object({ id, fileIds: z.array(id).min(1).max(20) }), { id: entryId, fileIds }, (workspaceId, data) =>
    service.addAttachments(workspaceId, data.id, data.fileIds),
  );
}

export async function removeAttachment(entryId: string, fileId: string) {
  return run(z.object({ id, fileId: id }), { id: entryId, fileId }, (workspaceId, data) =>
    service.removeAttachment(workspaceId, data.id, data.fileId),
  );
}

/* Accounts */

export async function createAccount(input: AccountInput): Promise<ActionResult<string>> {
  return run(accountSchema, input, service.createAccount);
}

export async function updateAccount(input: UpdateAccountInput) {
  return run(updateAccountSchema, input, service.updateAccount);
}

export async function previewImport(input: ImportPreviewInput) {
  return run(importPreviewSchema, input, service.previewImport);
}

export async function importTransactions(input: ImportInput) {
  return run(importSchema, input, service.importTransactions);
}

export async function setOpeningDate(entryId: string, date: string) {
  return run(openingDateSchema, { entryId, date }, (workspaceId, data) => service.setOpeningDate(workspaceId, data.entryId, data.date));
}

export async function renameAccount(accountId: string, name: string, icon?: string, color?: number) {
  return run(renameAccountSchema, { id: accountId, name, icon, color }, (workspaceId, data) =>
    service.renameAccount(workspaceId, data.id, data.name, data.icon, data.color),
  );
}

export async function setAccountArchived(accountId: string, archived: boolean) {
  return run(z.object({ id, archived: z.boolean() }), { id: accountId, archived }, (workspaceId, data) =>
    service.setAccountArchived(workspaceId, data.id, data.archived),
  );
}

export async function deleteAccount(accountId: string) {
  return run(withId, { id: accountId }, (workspaceId, data) => service.deleteAccount(workspaceId, data.id));
}

/* Exchange rates */

export async function setRate(input: RateInput) {
  return run(rateSchema, input, service.setRate);
}

const currencyCode = z.object({ currency: z.string().refine(isCurrency, "Choose a currency") });

export async function releaseRate(currency: string) {
  return run(currencyCode, { currency }, async (workspaceId, data) => {
    const settings = await service.getSettings(workspaceId);
    if (settings) await service.releaseRate(workspaceId, data.currency, today(settings.timeZone));
  });
}

export async function followCurrency(currency: string) {
  return run(currencyCode, { currency }, async (workspaceId, data) => {
    await service.followCurrency(workspaceId, data.currency);
    // Its rates straight away; if the feed is down they follow later.
    await syncRatesQuietly(workspaceId);
  });
}

export async function unfollowCurrency(currency: string) {
  return run(currencyCode, { currency }, (workspaceId, data) => service.unfollowCurrency(workspaceId, data.currency));
}

/** Fetches missing rates now, rather than waiting for the next background try. */
export async function updateRates(): Promise<ActionResult<number>> {
  return run(z.object({}), {}, async (workspaceId) => {
    try {
      return await syncRates(workspaceId, { force: true });
    } catch (error) {
      logger.warn({ err: error }, "could not fetch exchange rates");
      throw new service.FinanceError("Couldn’t reach the rate service. Try again later.");
    }
  });
}

export async function deleteRate(rateId: string) {
  return run(withId, { id: rateId }, (workspaceId, data) => service.deleteRate(workspaceId, data.id));
}

/* Recurring */

export async function saveRecurring(input: RecurringInput, recurringId?: string): Promise<ActionResult<string>> {
  return run(recurringSchema, input, (workspaceId, data) => service.saveRecurring(workspaceId, data, recurringId || undefined));
}

export async function setRecurringAmount(recurringId: string, amount: string) {
  return run(recurringAmountSchema, { id: recurringId, amount }, (workspaceId, data) => service.setRecurringAmount(workspaceId, data.id, data.amount));
}

export async function deleteRecurring(recurringId: string) {
  return run(withId, { id: recurringId }, (workspaceId, data) => service.deleteRecurring(workspaceId, data.id));
}

export async function recordOccurrence(input: OccurrenceInput): Promise<ActionResult<string>> {
  return run(occurrenceSchema, input, service.recordOccurrence);
}

export async function skipOccurrence(recurringId: string, occurrence: string) {
  return run(skipOccurrenceSchema, { recurringId, occurrence }, service.skipOccurrence);
}

export async function undoSkip(recurringId: string, occurrence: string) {
  return run(skipOccurrenceSchema, { recurringId, occurrence }, service.undoSkip);
}

/* Budget */

export async function setBudget(input: BudgetInput) {
  return run(budgetSchema, input, service.setBudget);
}

export async function copyBudget(month: string): Promise<ActionResult<number>> {
  return run(copyBudgetSchema, { month }, service.copyBudget);
}

/* Goals */

export async function saveGoal(input: GoalInput, goalId?: string): Promise<ActionResult<string>> {
  return run(goalSchema, input, (workspaceId, data) => service.saveGoal(workspaceId, data, goalId || undefined));
}

export async function deleteGoal(goalId: string) {
  return run(withId, { id: goalId }, (workspaceId, data) => service.deleteGoal(workspaceId, data.id));
}

/* Tags and payees */

export async function saveTag(input: TagInput, tagId?: string): Promise<ActionResult<string>> {
  return run(tagSchema, input, (workspaceId, data) => service.saveTag(workspaceId, data, tagId || undefined));
}

export async function saveRule(input: RuleInput, ruleId?: string) {
  return run(ruleSchema, input, (workspaceId, data) => service.saveRule(workspaceId, data, ruleId || undefined));
}

export async function deleteRule(ruleId: string) {
  return run(withId, { id: ruleId }, (workspaceId, data) => service.deleteRule(workspaceId, data.id));
}

export async function setRuleEnabled(ruleId: string, enabled: boolean) {
  return run(ruleEnabledSchema, { id: ruleId, enabled }, (workspaceId, data) => service.setRuleEnabled(workspaceId, data.id, data.enabled));
}

export async function orderRules(ids: string[]) {
  return run(ruleOrderSchema, { ids }, service.orderRules);
}

export async function deleteTag(tagId: string) {
  return run(withId, { id: tagId }, (workspaceId, data) => service.deleteTag(workspaceId, data.id));
}

export async function renamePayee(input: RenamePayeeInput): Promise<ActionResult<number>> {
  return run(renamePayeeSchema, input, service.renamePayee);
}

export async function addPayee(input: PayeeDetailsInput) {
  return run(payeeDetailsSchema, input, service.addPayee);
}

export async function deletePayee(input: PayeeInput) {
  return run(payeeSchema, input, service.deletePayee);
}

export async function savePayee(input: PayeeDetailsInput) {
  return run(payeeDetailsSchema, input, service.savePayee);
}
