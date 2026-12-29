import "server-only";

import { eq } from "drizzle-orm";

import {
  financeAccount,
  financeBudget,
  financeDocument,
  financeFile,
  financeGoal,
  financePayee,
  financePosting,
  financeRate,
  financeReconciliation,
  financeRecurring,
  financeRule,
  financeTag,
  financeWatchedCurrency,
} from "@/db/schema";
import { accountKinds, sameName } from "@/lib/accounts";
import type { Backup, SetupPart } from "@/lib/backup";
import type { Tx } from "@/server/audit";
import { namesHere } from "@/server/service/payees";

/*
 * How someone set up their books, apart from what happened in them: brought over from a backup, or
 * from another workspace when a new one starts as a copy.
 */

export type Owned =
  | typeof financeAccount
  | typeof financeBudget
  | typeof financeDocument
  | typeof financeFile
  | typeof financeGoal
  | typeof financePayee
  | typeof financePosting
  | typeof financeRate
  | typeof financeReconciliation
  | typeof financeRecurring
  | typeof financeRule
  | typeof financeTag
  | typeof financeWatchedCurrency;

/** A table's rows for one workspace, without its id, which a backup must not carry. */
export async function ownRows<T extends Owned>(tx: Tx, table: T, workspaceId: string) {
  const rows = (await tx.select().from(table as typeof financeAccount).where(eq(table.workspaceId, workspaceId))) as unknown as T["$inferSelect"][];
  return rows.map((row) => {
    const rest: Record<string, unknown> = { ...row };
    delete rest.workspaceId;
    return rest as Omit<T["$inferSelect"], "workspaceId">;
  });
}

/** What `mergeParts` reads of a backup. */
export type Setup = Pick<Backup, "accounts" | "payees" | "rules" | "budgets" | "recurring" | "goals"> & {
  settings: Pick<Backup["settings"], "baseCurrency">;
  tags: (Omit<Backup["tags"][number], "color"> & { color: string })[];
};

/** The categories in use, payees, tags and rules of a workspace, as if they were made now. */
export async function setupOf(tx: Tx, { id, baseCurrency }: { id: string; baseCurrency: string }): Promise<Setup> {
  const now = new Date();
  const fresh = <T extends object>(rows: T[]) => rows.map((row) => ({ ...row, createdAt: now, updatedAt: now }));
  // Nothing points at a payee or a rule, so theirs get new ids when they are added.
  const unnumbered = <T extends { id: string }>(rows: T[]) => fresh(rows).map((row) => ({ ...row, id: undefined }));
  return {
    settings: { baseCurrency },
    accounts: fresh((await ownRows(tx, financeAccount, id)).filter((account) => !account.archivedAt)),
    payees: unnumbered(await ownRows(tx, financePayee, id)),
    tags: fresh(await ownRows(tx, financeTag, id)),
    rules: unnumbered(await ownRows(tx, financeRule, id)),
    budgets: [],
    recurring: [],
    goals: [],
  };
}

/**
 * Adds the chosen parts of a setup beside what is there. Things are matched by name and what
 * already exists is left alone; transactions, accounts and balances are never touched.
 */
export async function mergeParts(tx: Tx, { id: workspaceId, baseCurrency }: { id: string; baseCurrency: string }, setup: Setup, parts: SetupPart[]) {
  const wants = new Set(parts);
  const added: Partial<Record<SetupPart, number>> = {};
  let skipped = 0;
  const count = (part: SetupPart) => (added[part] = (added[part] ?? 0) + 1);
  const key = (name: string) => name.trim().toLowerCase();

  // Budgets and a rule's "above" are in the base currency: 500 euro must not become 500 dollar.
  const sameCurrency = baseCurrency === setup.settings.baseCurrency;

  const accounts = await tx.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId));
  const tags = await tx.select().from(financeTag).where(eq(financeTag.workspaceId, workspaceId));
  /** An account is known by its name and, for money, its currency. */
  const nameAndCurrency = (a: { name: string; currency: string | null }) => `${key(a.name)}|${a.currency ?? ""}`;
  const accountByName = new Map(accounts.map((a) => [nameAndCurrency(a), a]));
  const tagByName = new Map(tags.map((t) => [key(t.name), t.id]));
  /** The account here that stands for one in the file, if there is one of the same kind of thing. */
  const here = (id: string | null) => {
    const theirs = setup.accounts.find((a) => a.id === id);
    const mine = theirs && accountByName.get(nameAndCurrency(theirs));
    return mine && mine.type === accountKinds[theirs.kind].type ? mine.id : null;
  };

  if (wants.has("categories")) {
    for (const theirs of setup.accounts) {
      if (accountKinds[theirs.kind].group !== "category") continue;
      if ([...accountByName.values()].some((mine) => sameName(mine, theirs))) {
        skipped++;
        continue;
      }
      const [row] = await tx.insert(financeAccount).values({ ...theirs, id: crypto.randomUUID(), workspaceId, type: accountKinds[theirs.kind].type }).returning();
      accountByName.set(nameAndCurrency(row), row);
      count("categories");
    }
  }
  if (wants.has("payees")) {
    for (const theirs of setup.payees) {
      const aliases = await namesHere(tx, workspaceId, theirs);
      const done = aliases && (await tx.insert(financePayee).values({ ...theirs, aliases, workspaceId, categoryId: here(theirs.categoryId), accountId: here(theirs.accountId) }).onConflictDoNothing().returning());
      if (done?.length) count("payees");
      else skipped++;
    }
  }
  if (wants.has("tags")) {
    for (const theirs of setup.tags) {
      if (tagByName.has(key(theirs.name))) {
        skipped++;
        continue;
      }
      const [row] = await tx.insert(financeTag).values({ ...theirs, id: crypto.randomUUID(), workspaceId }).returning();
      tagByName.set(key(row.name), row.id);
      count("tags");
    }
  }
  if (wants.has("rules")) {
    const existing = await tx.select().from(financeRule).where(eq(financeRule.workspaceId, workspaceId));
    const seen = new Set(existing.map((r) => `${r.type}:${key(r.match)}`));
    let position = Math.max(0, ...existing.map((r) => r.position));
    for (const theirs of [...setup.rules].sort((a, b) => a.position - b.position)) {
      const categoryId = here(theirs.categoryId);
      const theirTag = setup.tags.find((t) => t.id === theirs.tagId);
      const tagId = (theirTag && tagByName.get(key(theirTag.name))) ?? null;
      // A rule that would do nothing here (its category and tag are missing) is not worth adding.
      if (seen.has(`${theirs.type}:${key(theirs.match)}`) || (!categoryId && !tagId && !theirs.payee) || (theirs.amountOver && !sameCurrency)) {
        skipped++;
        continue;
      }
      await tx.insert(financeRule).values({ ...theirs, workspaceId, categoryId, tagId, position: ++position });
      count("rules");
    }
  }
  if (wants.has("budgets")) {
    for (const theirs of setup.budgets) {
      const categoryId = sameCurrency ? here(theirs.categoryId) : null;
      const done = categoryId
        ? await tx.insert(financeBudget).values({ ...theirs, workspaceId, categoryId }).onConflictDoNothing().returning()
        : [];
      if (done.length) count("budgets");
      else skipped++;
    }
  }
  if (wants.has("recurring")) {
    const existing = await tx.select().from(financeRecurring).where(eq(financeRecurring.workspaceId, workspaceId));
    const seen = new Set(existing.map((r) => `${r.type}:${key(r.name)}`));
    for (const theirs of setup.recurring) {
      const categoryId = here(theirs.categoryId);
      const splits = theirs.splits?.flatMap((line) => {
        const mine = here(line.categoryId);
        return mine ? [{ ...line, categoryId: mine }] : [];
      });
      if (!categoryId || splits?.length !== theirs.splits?.length || seen.has(`${theirs.type}:${key(theirs.name)}`)) {
        skipped++;
        continue;
      }
      await tx.insert(financeRecurring).values({ ...theirs, id: crypto.randomUUID(), workspaceId, categoryId, splits, accountId: here(theirs.accountId) });
      count("recurring");
    }
  }
  if (wants.has("goals")) {
    const existing = await tx.select().from(financeGoal).where(eq(financeGoal.workspaceId, workspaceId));
    const seen = new Set(existing.map((g) => key(g.name)));
    const followed = new Set(existing.map((g) => g.accountId));
    for (const theirs of setup.goals) {
      if (seen.has(key(theirs.name))) {
        skipped++;
        continue;
      }
      // An account here is followed by one goal, in the account's own currency.
      const mine = accounts.find((a) => a.id === here(theirs.accountId));
      const accountId = mine && mine.currency === theirs.currency && !followed.has(mine.id) ? mine.id : null;
      followed.add(accountId);
      await tx.insert(financeGoal).values({ ...theirs, id: crypto.randomUUID(), workspaceId, accountId });
      count("goals");
    }
  }
  return { added, skipped };
}
