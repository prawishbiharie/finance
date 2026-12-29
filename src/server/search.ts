import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { financeGoal } from "@/db/schema";
import { accountKinds, displayName } from "@/lib/accounts";
import type { IsoDate } from "@/lib/dates";
import { noResults, SEARCH_MIN_LENGTH, type SearchResults } from "@/lib/search";
import { listAccounts, listEntries, recentCounterparties, tagOptions } from "@/server/queries";

/** How many of each kind are shown. */
const LIMIT = 5;

/** Everything in a workspace with a page of its own that matches what is typed, a few of each kind. */
export async function search(workspaceId: string, typed: string, day: IsoDate): Promise<SearchResults> {
  const q = typed.trim().slice(0, 100);
  if (q.length < SEARCH_MIN_LENGTH) return noResults;

  const [accounts, payees, tags, goals, { entries, total }] = await Promise.all([
    listAccounts(workspaceId),
    recentCounterparties(workspaceId),
    tagOptions(workspaceId),
    db.select({ id: financeGoal.id, name: financeGoal.name }).from(financeGoal).where(eq(financeGoal.workspaceId, workspaceId)),
    listEntries(workspaceId, { q }, { day, pageSize: LIMIT }),
  ]);
  const needle = q.toLowerCase();
  const starts = ({ name }: { name: string }) => Number(name.toLowerCase().startsWith(needle));
  /** Those with it in their name, or in another name of theirs; the ones that start with it first. */
  const matching = <T extends { name: string; aliases?: string[] }>(list: T[]) =>
    list
      .filter(({ name, aliases = [] }) => [name, ...aliases].some((called) => called.toLowerCase().includes(needle)))
      .sort((a, b) => starts(b) - starts(a))
      .slice(0, LIMIT);
  const group = (wanted: "money" | "category") => matching(accounts.filter(({ kind }) => accountKinds[kind].group === wanted));

  return {
    accounts: group("money").map((account) => ({ id: account.id, name: displayName(account, accounts), kind: account.kind })),
    payees: matching(payees).map(({ name }) => ({ name })),
    categories: group("category").map(({ id, name, kind, icon }) => ({ id, name, kind, icon })),
    tags: matching(tags),
    goals: matching(goals),
    entries: entries.map(({ id, description, counterparty, date, kind, total, currency }) => ({
      id,
      description,
      counterparty,
      date,
      kind,
      total: total.toString(),
      currency,
    })),
    total,
  };
}
