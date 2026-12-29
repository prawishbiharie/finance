import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// Relative imports: drizzle-kit reads this file and does not resolve the `@/` alias.
import type { AccountDetails } from "../../lib/account-details";
import type { PayeeKind } from "../../lib/payees";
import type { SplitLine } from "../../lib/splits";
import { user } from "./auth";
import { financeFile } from "./files";
import { workspaceId } from "./workspace";

/*
 * Double-entry ledger.
 *
 *   account   what money sits in or flows through (bank, card, groceries, salary, payables…)
 *   entry     one business event on one date ("Albert Heijn, 42.10")
 *   posting   one line of an entry: an amount on an account. Positive = debit, negative = credit.
 *             A split expense or income has one posting per category; a refund credits the
 *             expense categories it gives money back on.
 *   document  an open item: a payable (bill you owe) or receivable (money owed to you).
 *             Its payable/receivable postings carry `document_id`; their sum is what is still open.
 *
 * Planning sits beside the ledger and never changes balances:
 *
 *   recurring a bill, subscription or income that repeats; recording an occurrence writes an
 *             entry (paid now, or an open item) linked by `recurring_id` and moves `next_date` on.
 *   budget    a planned amount per category and month, compared with the ledger's actuals.
 *   goal      a savings target, measured by a linked account's balance or a saved amount.
 *
 * Tags label entries across categories ("Holiday 2026", "Tax deductible"); they never change
 * balances either.
 *
 * Multi-currency: a posting's `amount` is in its own `currency`; `weight` is the same value in
 * the entry's currency. Every entry balances on weights: SUM(weight) = 0. Same-currency entries
 * have weight = amount; a EUR -> USD transfer weighs the USD side in EUR.
 */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
/** 4 decimals covers every ISO currency (max 3) with room for rounding. */
const money = (name: string) => numeric(name, { precision: 20, scale: 4 });
/** Many decimals: one unit of a weak currency can be worth a millionth of the base currency. */
const rateValue = (name: string) => numeric(name, { precision: 34, scale: 20 });

export const accountType = pgEnum("finance_account_type", ["asset", "liability", "equity", "income", "expense"]);
export const accountKind = pgEnum("finance_account_kind", [
  "bank",
  "cash",
  "savings",
  "investment",
  "card",
  "prepaid",
  "loan",
  "receivable",
  "payable",
  "equity",
  "income",
  "expense",
]);
export const entryKind = pgEnum("finance_entry_kind", [
  "expense",
  "income",
  "transfer",
  "payable",
  "receivable",
  "payment",
  "receipt",
  "opening",
  "refund",
]);
export const documentKind = pgEnum("finance_document_kind", ["payable", "receivable"]);
export const flowType = pgEnum("finance_flow_type", ["expense", "income"]);
export const frequency = pgEnum("finance_frequency", ["weekly", "biweekly", "monthly", "quarterly", "half_yearly", "yearly"]);

export const financeAccount = pgTable(
  "finance_account",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    kind: accountKind("kind").notNull(),
    type: accountType("type").notNull(),
    /** Emoji shown beside a category; null for other accounts (they get an icon by kind). */
    icon: text("icon"),
    /** A category's colour slot in charts (see `categoryColor`), so it looks the same in every period. */
    color: integer("color"),
    /** Fixed currency for money accounts; null = any currency (categories, payables, receivables). */
    currency: char("currency", { length: 3 }),
    /** Created by setup (payables, receivables, opening balances): cannot be removed. */
    system: boolean("system").notNull().default(false),
    /** What the bank said a money account held on `balanceDate` (debit-positive); null when not given. */
    statedBalance: money("stated_balance"),
    balanceDate: date("balance_date", { mode: "string" }),
    /** A money account's bank, card or loan facts (`lib/account-details.ts`). */
    details: jsonb("details").$type<AccountDetails>(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps(),
  },
  // Names differing only in capitals are the same name to a person; so too for tags and payees.
  // Accounts in different currencies may share a name (`sameName` in lib/accounts.ts).
  (t) => [uniqueIndex("finance_account_workspace_name_idx").on(t.workspaceId, sql`lower(${t.name})`, sql`coalesce(${t.currency}, '')`)],
);

export const financeRecurring = pgTable(
  "finance_recurring",
  {
    id: id(),
    workspaceId: workspaceId(),
    type: flowType("type").notNull(),
    /** Who it is paid to or received from ("Netflix", "Employer"). */
    name: text("name").notNull(),
    description: text("description"),
    categoryId: text("category_id")
      .notNull()
      .references(() => financeAccount.id, { onDelete: "restrict" }),
    /** The amount over two or more categories, `categoryId` being the first; null when it has one. */
    splits: jsonb("splits").$type<SplitLine[]>(),
    /** Account it is usually paid from or received in. */
    accountId: text("account_id").references(() => financeAccount.id, { onDelete: "set null" }),
    amount: money("amount").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    frequency: frequency("frequency").notNull(),
    /** The first occurrence not recorded or skipped yet. */
    nextDate: date("next_date", { mode: "string" }).notNull(),
    /** Day of the month monthly schedules fall on, so the 31st comes back after a short month. */
    anchorDay: integer("anchor_day").notNull(),
    /** Last day an occurrence may fall on; null = no end. */
    endDate: date("end_date", { mode: "string" }),
    ...timestamps(),
  },
  (t) => [
    index("finance_recurring_workspace_idx").on(t.workspaceId),
    index("finance_recurring_category_idx").on(t.categoryId),
    index("finance_recurring_account_idx").on(t.accountId),
    check("finance_recurring_amount_positive", sql`${t.amount} > 0`),
    check("finance_recurring_anchor_day", sql`${t.anchorDay} between 1 and 31`),
  ],
);

export const financeDocument = pgTable(
  "finance_document",
  {
    id: id(),
    workspaceId: workspaceId(),
    kind: documentKind("kind").notNull(),
    counterparty: text("counterparty").notNull(),
    description: text("description").notNull(),
    reference: text("reference"),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    currency: char("currency", { length: 3 }).notNull(),
    /** Total, always positive. What is still open comes from the ledger. */
    amount: money("amount").notNull(),
    ...timestamps(),
  },
  (t) => [
    index("finance_document_workspace_kind_idx").on(t.workspaceId, t.kind),
    check("finance_document_amount_positive", sql`${t.amount} > 0`),
  ],
);

export const financeEntry = pgTable(
  "finance_entry",
  {
    id: id(),
    workspaceId: workspaceId(),
    kind: entryKind("kind").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    description: text("description").notNull(),
    counterparty: text("counterparty"),
    notes: text("notes"),
    /** Currency the postings' weights are expressed in. */
    currency: char("currency", { length: 3 }).notNull(),
    /** The recurring item this entry was recorded for. */
    recurringId: text("recurring_id").references(() => financeRecurring.id, { onDelete: "set null" }),
    /** Which of its dates that was; it may have been paid on another day. */
    occurrence: date("occurrence", { mode: "string" }),
    /** On a refund: the expense (or bill) it gives money back for. */
    refundOfId: text("refund_of_id").references((): AnyPgColumn => financeEntry.id, { onDelete: "set null" }),
    /** On a card's fee: the payment of a bill it came on top of, which it is deleted with. */
    feeOfId: text("fee_of_id").references((): AnyPgColumn => financeEntry.id, { onDelete: "set null" }),
    /** Part of the stated balance of its account, so it is taken out of the opening balance. */
    inOpening: boolean("in_opening").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    index("finance_entry_workspace_date_idx").on(t.workspaceId, t.date),
    index("finance_entry_workspace_payee_idx").on(t.workspaceId, sql`lower(${t.counterparty})`),
    index("finance_entry_refund_idx").on(t.refundOfId),
    index("finance_entry_fee_idx").on(t.feeOfId),
    index("finance_entry_recurring_idx").on(t.recurringId),
  ],
);

/**
 * The lines of an entry. Their weights add up to zero, which the database checks itself at the end
 * of every transaction (the `finance_posting_balanced` trigger, written by hand in `0000_initial.sql`).
 */
export const financePosting = pgTable(
  "finance_posting",
  {
    id: id(),
    entryId: text("entry_id")
      .notNull()
      .references(() => financeEntry.id, { onDelete: "cascade" }),
    /** Denormalised from the entry so every query can filter by owner directly. */
    workspaceId: workspaceId(),
    accountId: text("account_id")
      .notNull()
      .references(() => financeAccount.id, { onDelete: "restrict" }),
    amount: money("amount").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    weight: money("weight").notNull(),
    documentId: text("document_id").references(() => financeDocument.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("finance_posting_entry_idx").on(t.entryId),
    index("finance_posting_workspace_idx").on(t.workspaceId),
    index("finance_posting_account_idx").on(t.accountId),
    index("finance_posting_document_idx").on(t.documentId),
    check("finance_posting_nonzero", sql`${t.amount} <> 0`),
  ],
);

/**
 * A moment an account was checked against its bank statement: the statement's balance on a date.
 * Whether it still matches is worked out from the postings, never stored.
 */
export const financeReconciliation = pgTable(
  "finance_reconciliation",
  {
    id: id(),
    workspaceId: workspaceId(),
    accountId: text("account_id")
      .notNull()
      .references(() => financeAccount.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    /** Debit-positive, like postings: money owed on a card is negative. */
    balance: money("balance").notNull(),
    /** Entries dated on or before `date` that the statement doesn't show yet. */
    pendingEntryIds: jsonb("pending_entry_ids").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("finance_reconciliation_account_date_idx").on(t.accountId, t.date)],
);

export const financeAttachment = pgTable(
  "finance_attachment",
  {
    entryId: text("entry_id")
      .notNull()
      .references(() => financeEntry.id, { onDelete: "cascade" }),
    fileId: text("file_id")
      .notNull()
      .references(() => financeFile.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.entryId, t.fileId] }), index("finance_attachment_file_idx").on(t.fileId)],
);

/**
 * What is kept about a payee beyond its name: payees added by hand, and the details and defaults
 * of any payee. Entries name their payee in text, so one needs no row here just to exist.
 */
export const financePayee = pgTable(
  "finance_payee",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    /** What it is called besides `name`: by a bank, or before it was renamed. */
    aliases: text("aliases").array().notNull().default([]),
    kind: text("kind").$type<PayeeKind>(),
    /** Filled in on a new transaction with this payee, when its type fits the category. */
    categoryId: text("category_id").references(() => financeAccount.id, { onDelete: "set null" }),
    accountId: text("account_id").references(() => financeAccount.id, { onDelete: "set null" }),
    /** A phone number or email address. */
    contact: text("contact"),
    website: text("website"),
    /** Where to pay them. */
    bank: text("bank"),
    accountNumber: text("account_number"),
    notes: text("notes"),
    /** A small JPEG as a data URL (see lib/payee-picture.ts). */
    picture: text("picture"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("finance_payee_workspace_name_idx").on(t.workspaceId, sql`lower(${t.name})`),
    index("finance_payee_category_idx").on(t.categoryId),
    index("finance_payee_account_idx").on(t.accountId),
  ],
);

/** A label for entries, with one of the palette's colours (see lib/tags). */
export const financeTag = pgTable(
  "finance_tag",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    ...timestamps(),
  },
  (t) => [uniqueIndex("finance_tag_workspace_name_idx").on(t.workspaceId, sql`lower(${t.name})`)],
);

export const financeEntryTag = pgTable(
  "finance_entry_tag",
  {
    entryId: text("entry_id")
      .notNull()
      .references(() => financeEntry.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => financeTag.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.entryId, t.tagId] }), index("finance_entry_tag_tag_idx").on(t.tagId)],
);

/**
 * Exchange rates for reporting: 1 `currency` = `rate` × `base_currency`, valid from `date`. An
 * "auto" rate is fetched; a "manual" one stays in force until a later manual one, or `endDate`.
 */
export const financeRate = pgTable(
  "finance_rate",
  {
    id: id(),
    workspaceId: workspaceId(),
    currency: char("currency", { length: 3 }).notNull(),
    baseCurrency: char("base_currency", { length: 3 }).notNull(),
    rate: rateValue("rate").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    source: text("source").$type<"auto" | "manual">().notNull().default("auto"),
    /** Manual only: what 1 `currency` costs to buy, when that differs from `rate` (what selling it gets). */
    buyRate: rateValue("buy_rate"),
    /** Manual only: the first day fetched rates apply again. */
    endDate: date("end_date", { mode: "string" }),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("finance_rate_unique_idx").on(t.workspaceId, t.currency, t.baseCurrency, t.date, t.source),
    check("finance_rate_positive", sql`${t.rate} > 0`),
    check("finance_rate_buy_positive", sql`${t.buyRate} > 0`),
  ],
);

/** Currencies followed on the exchange rates page without holding any. */
export const financeWatchedCurrency = pgTable(
  "finance_watched_currency",
  {
    workspaceId: workspaceId(),
    currency: char("currency", { length: 3 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.currency] })],
);

/** Planned amount per category and month, in the base currency. */
export const financeBudget = pgTable(
  "finance_budget",
  {
    workspaceId: workspaceId(),
    categoryId: text("category_id")
      .notNull()
      .references(() => financeAccount.id, { onDelete: "cascade" }),
    /** First day of the month. */
    month: date("month", { mode: "string" }).notNull(),
    amount: money("amount").notNull(),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.categoryId, t.month] }),
    index("finance_budget_category_idx").on(t.categoryId),
    check("finance_budget_amount_positive", sql`${t.amount} > 0`),
  ],
);

export const financeGoal = pgTable(
  "finance_goal",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    targetAmount: money("target_amount").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    targetDate: date("target_date", { mode: "string" }),
    /** Progress is this account's balance; without one it is `saved_amount`. */
    accountId: text("account_id").references(() => financeAccount.id, { onDelete: "set null" }),
    savedAmount: money("saved_amount").notNull().default("0"),
    ...timestamps(),
  },
  (t) => [
    index("finance_goal_workspace_idx").on(t.workspaceId),
    index("finance_goal_account_idx").on(t.accountId),
    check("finance_goal_target_positive", sql`${t.targetAmount} > 0`),
    check("finance_goal_saved_not_negative", sql`${t.savedAmount} >= 0`),
  ],
);

export type FinanceAccount = typeof financeAccount.$inferSelect;
export type FinanceEntry = typeof financeEntry.$inferSelect;
export type FinancePosting = typeof financePosting.$inferSelect;
export type FinanceDocument = typeof financeDocument.$inferSelect;
export type AccountKind = (typeof accountKind.enumValues)[number];
export type AccountType = (typeof accountType.enumValues)[number];
export type EntryKind = (typeof entryKind.enumValues)[number];
export type DocumentKind = (typeof documentKind.enumValues)[number];
export type FlowType = (typeof flowType.enumValues)[number];
export type Frequency = (typeof frequency.enumValues)[number];
export type FinanceRecurring = typeof financeRecurring.$inferSelect;
export type FinanceGoal = typeof financeGoal.$inferSelect;
export type FinanceTag = typeof financeTag.$inferSelect;

/** "When the payee contains …": fills in a category, a tag or a tidier payee name. Applied in `position` order. */
export const financeRule = pgTable(
  "finance_rule",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** Matched against the payee and the description, ignoring case. */
    match: text("match").notNull(),
    type: flowType("type").notNull(),
    /** Only above this amount, when set. */
    amountOver: money("amount_over"),
    categoryId: text("category_id").references(() => financeAccount.id, { onDelete: "set null" }),
    tagId: text("tag_id").references(() => financeTag.id, { onDelete: "set null" }),
    payee: text("payee"),
    position: integer("position").notNull(),
    /** A rule turned off is kept but does nothing. */
    enabled: boolean("enabled").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    index("finance_rule_workspace_idx").on(t.workspaceId, t.position),
    index("finance_rule_category_idx").on(t.categoryId),
    index("finance_rule_tag_idx").on(t.tagId),
    check("finance_rule_amount_positive", sql`${t.amountOver} > 0`),
  ],
);

/** What one person wants to be notified about, in every workspace. No row means the defaults. */
export const financeNoticeSettings = pgTable("finance_notice_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** How many days ahead the notifications list bills and expected money. */
  noticeDays: integer("notice_days").notNull().default(7),
  /** Whether expected income and open invoices show in the notifications too. */
  noticeIncome: boolean("notice_income").notNull().default(true),
  /** Kinds of notification switched off (see lib/notices.ts). */
  noticeOff: text("notice_off").array().notNull().default([]),
});

/** What one person snoozed or dismissed in one workspace. The notifications themselves are worked out, never stored. */
export const financeNoticeState = pgTable(
  "finance_notice_state",
  {
    workspaceId: workspaceId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    /** Hidden until this day; for good when empty. */
    until: date("until"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId, t.key] })],
);
