import { index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { workspaceId } from "./workspace";

/**
 * Every uploaded receipt or document. `bucket` + `key` locate the object in S3; ledger
 * entries link files through `finance_attachment`.
 */
export const financeFile = pgTable(
  "finance_file",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: workspaceId(),
    bucket: text("bucket").notNull(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    /** When its transaction was deleted, or it was taken off. It is kept a while, so it can come back (see `server/files.ts`). */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("finance_file_workspace_idx").on(t.workspaceId),
    index("finance_file_deleted_idx").on(t.deletedAt),
    uniqueIndex("finance_file_bucket_key_idx").on(t.bucket, t.key),
  ],
);

export type FinanceFile = typeof financeFile.$inferSelect;
