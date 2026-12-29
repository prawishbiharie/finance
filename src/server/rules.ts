import "server-only";

import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeEntry, financeEntryTag, financePosting, financeRule, financeTag } from "@/db/schema/ledger";
import { likePattern } from "@/lib/like";
import { fromUnits, toUnits } from "@/lib/money";
import { applyRules, type Rule } from "@/lib/rules";
import { datedConverter } from "@/server/queries/rates";
import { getSettings } from "@/server/service/settings";

/**
 * Weighs amounts for rules, which are in the base currency: gives an amount at the rate of its day,
 * or undefined without one. Reads the rates, so get it before opening a transaction.
 */
export async function ruleAmounts(workspaceId: string) {
  const [settings, convert] = await Promise.all([getSettings(workspaceId), datedConverter(workspaceId)]);
  return (units: bigint, currency: string, date: string) => {
    const [into, amount] = convert(units, currency, date);
    return into === settings?.baseCurrency ? fromUnits(amount) : undefined;
  };
}
export type RuleAmounts = Awaited<ReturnType<typeof ruleAmounts>>;

/** The user's rules, in the order they apply. A rule's archived category is left out. */
export async function listRules(workspaceId: string, executor: Pick<typeof db, "select"> = db): Promise<Rule[]> {
  return executor
    .select({
      id: financeRule.id,
      match: financeRule.match,
      type: financeRule.type,
      amountOver: financeRule.amountOver,
      categoryId: sql<string | null>`case when ${financeAccount.archivedAt} is null then ${financeRule.categoryId} end`,
      tagId: financeRule.tagId,
      payee: financeRule.payee,
      enabled: financeRule.enabled,
    })
    .from(financeRule)
    .leftJoin(financeAccount, eq(financeAccount.id, financeRule.categoryId))
    .where(eq(financeRule.workspaceId, workspaceId))
    .orderBy(asc(financeRule.position), asc(financeRule.createdAt));
}

/** How one past transaction would change if a rule had applied to it. */
export type RuleChange = {
  entryId: string;
  date: string;
  description: string;
  counterparty: string | null;
  /** The amount in the transaction's currency. */
  total: bigint;
  currency: string;
  category?: { postingId: string; fromId: string; from: string; toId: string; to: string };
  payee?: string;
  tag?: { id: string; name: string };
};

/**
 * The past expenses or income a rule matches and would change, newest first. Refunds, transfers
 * and payments are left alone, as are the categories of a split.
 */
export async function ruleChanges(executor: Pick<typeof db, "select">, workspaceId: string, ruleId: string, inBase: RuleAmounts) {
  const rule = (await listRules(workspaceId, executor)).find((r) => r.id === ruleId);
  if (!rule) return undefined;
  const pattern = likePattern(rule.match);
  const entries = await executor
    .select()
    .from(financeEntry)
    .where(
      and(
        eq(financeEntry.workspaceId, workspaceId),
        inArray(financeEntry.kind, rule.type === "expense" ? ["expense", "payable"] : ["income", "receivable"]),
        or(ilike(financeEntry.description, pattern), ilike(financeEntry.counterparty, pattern)),
      ),
    )
    .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt));
  if (entries.length === 0) return { rule, changes: [] as RuleChange[] };

  const ids = entries.map((entry) => entry.id);
  const lines = await executor
    .select({
      postingId: financePosting.id,
      entryId: financePosting.entryId,
      weight: financePosting.weight,
      accountId: financePosting.accountId,
      name: financeAccount.name,
      kind: financeAccount.kind,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(inArray(financePosting.entryId, ids));
  const tagged = rule.tagId
    ? await executor
        .select({ entryId: financeEntryTag.entryId })
        .from(financeEntryTag)
        .where(and(inArray(financeEntryTag.entryId, ids), eq(financeEntryTag.tagId, rule.tagId)))
    : [];
  const hasTag = new Set(tagged.map((row) => row.entryId));
  const [tag] = rule.tagId
    ? await executor.select({ id: financeTag.id, name: financeTag.name }).from(financeTag).where(eq(financeTag.id, rule.tagId))
    : [];
  const [category] = rule.categoryId
    ? await executor.select({ name: financeAccount.name }).from(financeAccount).where(eq(financeAccount.id, rule.categoryId))
    : [];

  const changes: RuleChange[] = [];
  for (const entry of entries) {
    const categories = lines.filter((line) => line.entryId === entry.id && line.kind === rule.type);
    const units = categories.reduce((sum, line) => sum + toUnits(line.weight), 0n);
    const total = units < 0n ? -units : units;
    const result = applyRules([rule], {
      type: rule.type,
      payee: entry.counterparty ?? "",
      description: entry.description,
      amount: inBase(total, entry.currency, entry.date),
    });
    const change: RuleChange = {
      entryId: entry.id,
      date: entry.date,
      description: entry.description,
      counterparty: entry.counterparty,
      total,
      currency: entry.currency,
    };
    const [only] = categories;
    if (result.categoryId && category && categories.length === 1 && only.accountId !== result.categoryId) {
      change.category = { postingId: only.postingId, fromId: only.accountId, from: only.name, toId: result.categoryId, to: category.name };
    }
    if (result.payee && result.payee !== entry.counterparty) change.payee = result.payee;
    if (tag && result.tagIds.includes(tag.id) && !hasTag.has(entry.id)) change.tag = tag;
    if (change.category || change.payee || change.tag) changes.push(change);
  }
  return { rule, changes };
}
