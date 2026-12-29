import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeAttachment, financeBudget, financeEntry, financeGoal, financeRecurring } from "@/db/schema/ledger";

/** Which first steps are done, for the dashboard's getting-started list. One round trip. */
export async function setupProgress(workspaceId: string) {
  const has = (query: SQL) => sql<boolean>`exists(${query})`;
  const [row] = await db
    .select({
      // Setup itself adds one, for cash: that is not yet someone adding theirs.
      account: has(
        sql`select 1 from ${financeAccount} where ${financeAccount.workspaceId} = ${workspaceId} and ${financeAccount.system} = false and ${financeAccount.type} in ('asset', 'liability') offset 1`,
      ),
      transaction: has(sql`select 1 from ${financeEntry} where ${financeEntry.workspaceId} = ${workspaceId} and ${financeEntry.kind} <> 'opening'`),
      budget: has(sql`select 1 from ${financeBudget} where ${financeBudget.workspaceId} = ${workspaceId}`),
      recurring: has(sql`select 1 from ${financeRecurring} where ${financeRecurring.workspaceId} = ${workspaceId}`),
      goal: has(sql`select 1 from ${financeGoal} where ${financeGoal.workspaceId} = ${workspaceId}`),
      receipt: has(
        sql`select 1 from ${financeAttachment} inner join ${financeEntry} on ${financeEntry.id} = ${financeAttachment.entryId} where ${financeEntry.workspaceId} = ${workspaceId}`,
      ),
    })
    .from(sql`(select 1) as one`);
  return row;
}
