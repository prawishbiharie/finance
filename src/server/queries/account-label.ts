import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { financeAccount } from "@/db/schema/ledger";

/**
 * An account's name as lists show it: with its currency when another account has the same name,
 * which only another currency may (see `sameName` in lib/accounts.ts).
 */
export const accountLabel = (account: Record<"id" | "workspaceId" | "name" | "currency", AnyPgColumn> = financeAccount) =>
  sql<string>`case when ${account.currency} is not null and exists (select 1 from ${financeAccount} as twin where twin.workspace_id = ${account.workspaceId} and lower(twin.name) = lower(${account.name}) and twin.id <> ${account.id}) then ${account.name} || ' · ' || ${account.currency} else ${account.name} end`;
