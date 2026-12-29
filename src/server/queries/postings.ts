import "server-only";

import { desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financePosting } from "@/db/schema/ledger";
import { accountLabel } from "./account-label";

/** Postings of the given entries with their accounts. */
export async function postingsOf(entryIds: string[]) {
  if (entryIds.length === 0) return [];
  return db
    .select({
      id: financePosting.id,
      entryId: financePosting.entryId,
      amount: financePosting.amount,
      currency: financePosting.currency,
      weight: financePosting.weight,
      documentId: financePosting.documentId,
      accountId: financeAccount.id,
      accountName: accountLabel(),
      accountKind: financeAccount.kind,
      accountType: financeAccount.type,
      accountIcon: financeAccount.icon,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(inArray(financePosting.entryId, entryIds))
    .orderBy(desc(financePosting.amount));
}

export type PostingRow = Awaited<ReturnType<typeof postingsOf>>[number];
