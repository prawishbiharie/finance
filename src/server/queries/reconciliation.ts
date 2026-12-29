import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { financeAuditChange, financeAuditEvent } from "@/db/schema/audit";
import { financeEntry, financePosting, financeReconciliation } from "@/db/schema/ledger";
import type { AuditAction } from "@/lib/audit";
import type { IsoDate } from "@/lib/dates";
import { toUnits } from "@/lib/money";
import { expectedBalance } from "@/lib/reconcile";

const STATEMENT_ROWS = 300;

/** Past reconciliations of one account, newest first, each with whether it still holds. */
const reconciliationsOf = cache(async (workspaceId: string, accountId: string) => {
  const [saved, rows] = await Promise.all([
    db
      .select()
      .from(financeReconciliation)
      .where(and(eq(financeReconciliation.workspaceId, workspaceId), eq(financeReconciliation.accountId, accountId)))
      .orderBy(desc(financeReconciliation.date)),
    db
      .select({
        id: financePosting.id,
        entryId: financeEntry.id,
        date: financeEntry.date,
        amount: financePosting.amount,
        kind: financeEntry.kind,
        description: financeEntry.description,
        counterparty: financeEntry.counterparty,
        createdAt: financeEntry.createdAt,
      })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .where(and(eq(financePosting.workspaceId, workspaceId), eq(financePosting.accountId, accountId)))
      .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt), desc(financePosting.id)),
  ]);
  const lines = rows.map((row) => ({ ...row, amount: toUnits(row.amount) }));
  const history = saved.map((row) => {
    const balance = toUnits(row.balance);
    return { ...row, balance, off: balance - expectedBalance(lines, row.date, row.pendingEntryIds) };
  });
  return { history, lines };
});

export async function reconciliationHistory(workspaceId: string, accountId: string) {
  return (await reconciliationsOf(workspaceId, accountId)).history;
}

/** What to check against the statement of `date`: everything since the last match before it. */
export async function reconciliationFor(workspaceId: string, accountId: string, date: IsoDate) {
  const { history, lines } = await reconciliationsOf(workspaceId, accountId);
  const current = history.find((row) => row.date === date);
  const previous = history.find((row) => row.date < date);
  const wasPending = new Set(previous?.pendingEntryIds);
  const listed = lines
    .filter((line) => line.date <= date && line.kind !== "opening")
    .map((line) => ({
      ...line,
      wasPending: wasPending.has(line.entryId),
      // Dated in a period that was already checked, but written down after the check.
      addedLater: Boolean(previous && line.date <= previous.date && line.createdAt > previous.createdAt),
    }))
    .filter((line) => !previous || line.date > previous.date || line.wasPending || line.addedLater);
  return {
    history,
    current,
    previous,
    balance: expectedBalance(lines, date, []),
    lines: listed.slice(0, STATEMENT_ROWS),
    hidden: Math.max(0, listed.length - STATEMENT_ROWS),
  };
}

/** A transaction that weighs on a check differently than it did when that was made. */
export type ChangeSinceCheck = {
  entryId: string;
  description: string;
  date: IsoDate;
  /** What the account gained or lost by it, up to the day of the check. */
  difference: bigint;
  /** The last thing that happened to it. */
  event: { id: number; action: AuditAction; actorName: string | null; at: Date };
};

/**
 * Why a past check no longer matches: every transaction that counted for something else on its
 * day back then, from the audit log. Together with `unexplained`, which is from before the log,
 * they are exactly what the check is off by.
 */
export async function changesSinceCheck(workspaceId: string, accountId: string, checkId: string) {
  const { history, lines } = await reconciliationsOf(workspaceId, accountId);
  const check = history.find((row) => row.id === checkId);
  if (!check || check.off === 0n) return { changes: [], unexplained: 0n };

  // The event of the check itself. Restored with its account or a backup it is still that check;
  // copied in from elsewhere, what is known starts there.
  const logged = await db
    .select({ eventId: financeAuditChange.eventId, action: financeAuditEvent.action, after: financeAuditChange.after })
    .from(financeAuditChange)
    .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
    .where(and(eq(financeAuditEvent.workspaceId, workspaceId), eq(financeAuditChange.rowId, checkId), isNotNull(financeAuditChange.after)))
    .orderBy(desc(financeAuditChange.id));
  const made = logged.find((row) => row.action === "reconciliation.add" && new Date(String(row.after!.created_at)).getTime() === check.createdAt.getTime()) ?? logged[0];
  const since = made ? sql`${financeAuditEvent.id} > ${made.eventId}` : sql`${financeAuditEvent.at} > ${check.createdAt.toISOString()}::timestamptz`;

  const now = Map.groupBy(lines, (line) => line.entryId);
  const onAccount = (side: typeof financeAuditChange.before | typeof financeAuditChange.after) => sql`${side}->>'account_id' = ${accountId}`;
  const event = { id: financeAuditEvent.id, action: financeAuditEvent.action, actorName: financeAuditEvent.actorName, at: financeAuditEvent.at };
  const rows = await db
    .select({ change: financeAuditChange, event })
    .from(financeAuditChange)
    .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
    .where(
      and(
        eq(financeAuditEvent.workspaceId, workspaceId),
        since,
        or(
          and(eq(financeAuditChange.table, "finance_posting"), or(onAccount(financeAuditChange.before), onAccount(financeAuditChange.after))),
          and(
            eq(financeAuditChange.table, "finance_entry"),
            // On the account now, or taken off it since.
            or(
              now.size > 0 ? inArray(financeAuditChange.rowId, [...now.keys()]) : undefined,
              sql`exists (select 1 from ${financeAuditChange} line where line.item_id = ${financeAuditChange.itemId} and line.table_name = 'finance_posting' and line.before->>'account_id' = ${accountId})`,
            ),
          ),
        ),
      ),
    )
    .orderBy(asc(financeAuditChange.id));

  // Moved to another account since, with nothing else changed: the log has only its line.
  const byEntry = Map.groupBy(rows, (row) => row.change.itemId);
  const moved = [...byEntry].filter(([id, touched]) => !now.has(id) && !touched.some((row) => row.change.table === "finance_entry")).map(([id]) => id);
  const elsewhere = new Map(
    (moved.length > 0
      ? await db.select({ id: financeEntry.id, date: financeEntry.date, description: financeEntry.description }).from(financeEntry).where(inArray(financeEntry.id, moved))
      : []
    ).map((entry) => [entry.id, entry]),
  );

  const pending = new Set(check.pendingEntryIds);
  const counts = (entryId: string, date: string | undefined, amount: bigint) => (date !== undefined && date <= check.date && !pending.has(entryId) ? amount : 0n);
  const changes = [...byEntry].flatMap(([entryId, touched]): ChangeSinceCheck[] => {
    const current = now.get(entryId) ?? [];
    const entry = touched.filter((row) => row.change.table === "finance_entry").map((row) => row.change);
    // How each row was at the check: before the first change to it since.
    const first = new Map(touched.filter((row) => row.change.table === "finance_posting").toReversed().map(({ change }) => [change.rowId, change]));
    const last = (entry.at(-1)?.after ?? entry.at(-1)?.before ?? elsewhere.get(entryId)) as { date: string; description: string } | undefined;
    const dateNow = current[0]?.date;
    const dateThen = entry.length > 0 ? (entry[0].before?.date as string | undefined) : (dateNow ?? last?.date);
    const amountNow = current.reduce((sum, line) => sum + line.amount, 0n);
    const untouched = current.filter((line) => !first.has(line.id)).reduce((sum, line) => sum + line.amount, 0n);
    const amountThen = [...first.values()].reduce((sum, { before }) => (before?.account_id === accountId ? sum + toUnits(String(before.amount)) : sum), untouched);
    const difference = counts(entryId, dateNow, amountNow) - counts(entryId, dateThen, amountThen);
    if (difference === 0n) return [];
    return [
      {
        entryId,
        description: current[0]?.description ?? last?.description ?? "A transaction",
        date: dateNow ?? last?.date ?? check.date,
        difference,
        event: touched.at(-1)!.event,
      },
    ];
  });
  changes.sort((a, b) => b.event.id - a.event.id);
  return { changes, unexplained: -check.off - changes.reduce((sum, one) => sum + one.difference, 0n) };
}
