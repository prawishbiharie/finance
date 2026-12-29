import { sql } from "drizzle-orm";
import { bigint, boolean, index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import type { AuditAction, AuditDetail } from "../../lib/audit";
import { workspaceId } from "./workspace";

/*
 * The audit log. One event per action, with a change for every row it touched.
 *
 * The database writes it: a trigger on every finance table (`finance_audit_row`, by hand in
 * `0000_initial.sql`) records the row before and after, in the same transaction as the change itself.
 * What the app adds is who did it and what it was called, see `server/audit.ts`. A change nobody
 * named, such as one made straight in the database, is logged as "outside".
 *
 * Lines can only be added: another trigger refuses every change and delete, except when the
 * workspace itself is deleted.
 */

export const financeAuditEvent = pgTable(
  "finance_audit_event",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    workspaceId: workspaceId(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    /** Who did it; null for the app itself. No reference: the line outlives the person's account, with their name as it was. */
    actorId: text("actor_id"),
    actorName: text("actor_name"),
    action: text("action").$type<AuditAction>().notNull(),
    /** What the rows don't say, such as the format of a download. */
    detail: jsonb("detail").$type<AuditDetail>(),
  },
  (t) => [index("finance_audit_event_workspace_idx").on(t.workspaceId, t.id)],
);

export const financeAuditChange = pgTable(
  "finance_audit_change",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    eventId: bigint("event_id", { mode: "number" })
      .notNull()
      .references(() => financeAuditEvent.id, { onDelete: "cascade" }),
    table: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    /** What a person would say was changed: a line, tag or file belongs to its transaction, a budget to its category. */
    itemId: text("item_id").notNull(),
    /** What it was called at the time. */
    label: text("label"),
    /** Worked out by the app as a result, such as an opening balance that follows. */
    derived: boolean("derived").notNull().default(false),
    /** The row by column name, numbers as text; null when it was added, or deleted. */
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
  },
  (t) => [
    index("finance_audit_change_event_idx").on(t.eventId),
    index("finance_audit_change_item_idx").on(t.itemId),
    index("finance_audit_change_row_idx").on(t.rowId),
    // The payments of a bill, also those that are gone.
    index("finance_audit_change_document_idx")
      .on(sql`(coalesce(${t.after}, ${t.before}) ->> 'document_id')`)
      .where(sql`${t.table} = 'finance_posting'`),
  ],
);
