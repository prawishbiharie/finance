import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { financeAuditEvent } from "@/db/schema";
import type { AuditAction, AuditDetail } from "@/lib/audit";

/**
 * Who and what, for the audit log. The database logs every changed row by itself (see
 * `db/schema/audit.ts`); a change made through here also carries its name and the person.
 */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type Actor = { id: string; name: string };
const actors = new AsyncLocalStorage<Actor>();

/** Everything `work` changes is logged as done by this person. */
export const asActor = <T>(person: Actor, work: () => Promise<T>) => actors.run({ id: person.id, name: person.name }, work);

/** Names what this transaction does. Called again before anything changed, the later name counts. */
export async function nameChange(tx: Tx, action: AuditAction, detail?: AuditDetail) {
  const actor = actors.getStore();
  await tx.execute(sql`select
    set_config('finance.action', ${action}, true),
    set_config('finance.actor_id', ${actor?.id ?? ""}, true),
    set_config('finance.actor_name', ${actor?.name ?? ""}, true),
    set_config('finance.detail', ${detail ? JSON.stringify(detail) : ""}, true)`);
}

/** Runs a change in one transaction, under its name in the audit log. Every write goes through here. */
export function change<T>(action: AuditAction, work: (tx: Tx) => Promise<T>) {
  return db.transaction(async (tx) => {
    await nameChange(tx, action);
    return work(tx);
  });
}

/** What `work` writes follows from the change itself, so the log can tell the two apart. */
export async function derived<T>(tx: Tx, work: () => Promise<T>) {
  await tx.execute(sql`select set_config('finance.derived', 'on', true)`);
  const result = await work();
  await tx.execute(sql`select set_config('finance.derived', '', true)`);
  return result;
}

/** Logs something that changes no record: a download or a sign-in. */
export async function logEvent(workspaceId: string, person: Actor, action: AuditAction, detail?: AuditDetail) {
  await db.insert(financeAuditEvent).values({ workspaceId, actorId: person.id, actorName: person.name, action, detail: detail ?? null });
}
