import "server-only";

import { and, desc, eq } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Metadata } from "next";

import { db } from "@/db";
import { financeAccount, financeEntry, financeGoal, financeRecurring, financeRule, financeTag } from "@/db/schema/ledger";
import { displayName } from "@/lib/accounts";
import { getPayee, payeeIs, requireFinance } from "@/server/queries";

/** The name an item of the workspace has in `column` of its own table. */
const byId = (table: PgTable & { id: PgColumn; workspaceId: PgColumn }, column: PgColumn) => async (workspaceId: string, id: string) => {
  const [item] = await db.select({ name: column }).from(table).where(and(eq(table.id, id), eq(table.workspaceId, workspaceId)));
  return item?.name as string | undefined;
};

/** How each kind of item with a page of its own is found, and what it is called. */
const names = {
  account: async (workspaceId: string, id: string) => {
    const all = await db.select({ id: financeAccount.id, name: financeAccount.name, currency: financeAccount.currency }).from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId));
    const account = all.find((one) => one.id === id);
    return account && displayName(account, all);
  },
  goal: byId(financeGoal, financeGoal.name),
  recurring: byId(financeRecurring, financeRecurring.name),
  rule: byId(financeRule, financeRule.match),
  tag: byId(financeTag, financeTag.name),
  transaction: byId(financeEntry, financeEntry.description),
  payee: async (workspaceId: string, name: string) => {
    const used = await db
      .select({ name: financeEntry.counterparty })
      .from(financeEntry)
      .where(and(eq(financeEntry.workspaceId, workspaceId), payeeIs(name)))
      .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt))
      .limit(1);
    return used[0]?.name ?? (await getPayee(workspaceId, name))?.name;
  },
};

/**
 * What the browser tab says on an item's page: the item's own name. One that isn't in the open
 * workspace keeps the page's general title.
 */
export async function itemTitle(kind: keyof typeof names, id: string, general: string, title = (name: string) => name): Promise<Metadata> {
  const { workspaceId } = await requireFinance();
  const name = await names[kind](workspaceId, id);
  return { title: name ? title(name) : general };
}
