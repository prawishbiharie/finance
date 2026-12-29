import { sql } from "drizzle-orm";
import { char, check, index, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import type { MemberRole, WorkspaceColor } from "../../lib/workspaces";
import { user } from "./auth";

/**
 * A set of books: its accounts, transactions, budgets and everything else in `ledger.ts` point
 * here, never at a person. Who made it owns it; the others in it are in `finance_member`.
 */
export const financeWorkspace = pgTable(
  "finance_workspace",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    baseCurrency: char("base_currency", { length: 3 }).notNull(),
    /** IANA zone used for "today" and month boundaries, e.g. "Europe/Amsterdam". */
    timeZone: text("time_zone").notNull(),
    /** What its initials stand on (see `lib/workspaces.ts`). */
    color: text("color").$type<WorkspaceColor>().notNull().default("neutral"),
    /** Shown instead of the initials: a small JPEG as a data URL (see `lib/payee-picture.ts`). */
    picture: text("picture"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("finance_workspace_owner_idx").on(t.ownerId)],
);

/** The column every table of the books has. */
export const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => financeWorkspace.id, { onDelete: "cascade" });

/** People the owner invited, and once they accepted (`memberId`) their membership. */
export const financeMember = pgTable(
  "finance_member",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: workspaceId(),
    /** Lower case; only an account with this address can accept. */
    email: text("email").notNull(),
    /** What they can do (see `lib/workspaces.ts`). The owner has no row here. */
    role: text("role").$type<MemberRole>().notNull(),
    /** The secret in the invitation link. */
    token: text("token").notNull().unique(),
    memberId: text("member_id").references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("finance_member_workspace_email_idx").on(t.workspaceId, t.email),
    uniqueIndex("finance_member_workspace_member_idx").on(t.workspaceId, t.memberId),
    index("finance_member_member_idx").on(t.memberId),
    index("finance_member_email_idx").on(t.email),
    check("finance_member_role", sql`${t.role} in ('editor', 'viewer')`),
  ],
);

/** How one person arranged the dashboard of one workspace: its widgets point at accounts there. */
export const financeDashboard = pgTable(
  "finance_dashboard",
  {
    workspaceId: workspaceId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** JSON (see lib/dashboard). */
    layout: text("layout").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);
