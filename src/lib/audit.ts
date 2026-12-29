/** What the audit log can say was done. Safe to import anywhere; drizzle-kit reads it too, so no `@/` imports. */

export type AuditKind = "added" | "changed" | "deleted" | "restored" | "access";

/** Every action: how it reads in the log, which "Action" filter finds it, and whether what it deleted can come back. */
export const auditActions = {
  "transaction.add": { label: "Added a transaction", kind: "added" },
  "transaction.edit": { label: "Edited a transaction", kind: "changed" },
  "transaction.delete": { label: "Deleted a transaction", many: "Deleted transactions", kind: "deleted", restorable: true },
  "transaction.category": { label: "Changed the category", kind: "changed" },
  "transaction.tag": { label: "Tagged", kind: "changed" },
  "transaction.untag": { label: "Took a tag off", kind: "changed" },
  "transaction.import": { label: "Imported transactions", kind: "added" },
  "bill.pay": { label: "Recorded a payment", kind: "added" },
  "file.add": { label: "Attached a file", kind: "added" },
  "file.remove": { label: "Removed a file", kind: "deleted", restorable: true },

  "account.add": { label: "Added an account", kind: "added" },
  "account.edit": { label: "Edited an account", kind: "changed" },
  "account.archive": { label: "Archived an account", kind: "changed" },
  "account.unarchive": { label: "Took an account out of the archive", kind: "changed" },
  "account.delete": { label: "Deleted an account", kind: "deleted", restorable: true },
  "account.opening": { label: "Changed an opening date", kind: "changed" },
  "reconciliation.add": { label: "Reconciled an account", kind: "added" },
  "reconciliation.delete": { label: "Removed a reconciliation", kind: "deleted", restorable: true },

  "category.add": { label: "Added a category", kind: "added" },
  "category.edit": { label: "Edited a category", kind: "changed" },
  "category.archive": { label: "Archived a category", kind: "changed" },
  "category.unarchive": { label: "Took a category out of the archive", kind: "changed" },
  "category.delete": { label: "Deleted a category", kind: "deleted", restorable: true },

  "payee.add": { label: "Added a payee", kind: "added" },
  "payee.edit": { label: "Edited a payee", kind: "changed" },
  "payee.rename": { label: "Renamed a payee", kind: "changed" },
  "payee.delete": { label: "Deleted a payee", kind: "deleted", restorable: true },
  "tag.add": { label: "Added a tag", kind: "added" },
  "tag.edit": { label: "Edited a tag", kind: "changed" },
  "tag.delete": { label: "Deleted a tag", kind: "deleted", restorable: true },
  "rule.add": { label: "Added a rule", kind: "added" },
  "rule.edit": { label: "Edited a rule", kind: "changed" },
  "rule.on": { label: "Turned a rule on", kind: "changed" },
  "rule.off": { label: "Turned a rule off", kind: "changed" },
  "rule.order": { label: "Changed the order of the rules", kind: "changed" },
  "rule.delete": { label: "Deleted a rule", kind: "deleted", restorable: true },
  "rule.apply": { label: "Applied a rule to past transactions", kind: "changed" },

  "recurring.add": { label: "Added a recurring item", kind: "added" },
  "recurring.edit": { label: "Edited a recurring item", kind: "changed" },
  "recurring.record": { label: "Recorded a recurring item", kind: "added" },
  "recurring.skip": { label: "Skipped a recurring item", kind: "changed" },
  "recurring.unskip": { label: "Undid skipping a recurring item", kind: "changed" },
  "recurring.delete": { label: "Deleted a recurring item", kind: "deleted", restorable: true },
  "budget.edit": { label: "Changed a budget", kind: "changed" },
  "budget.copy": { label: "Copied last month’s budget", kind: "added" },
  "goal.add": { label: "Added a goal", kind: "added" },
  "goal.edit": { label: "Edited a goal", kind: "changed" },
  "goal.delete": { label: "Deleted a goal", kind: "deleted", restorable: true },
  "rate.set": { label: "Set an exchange rate", kind: "changed" },
  "rate.release": { label: "Went back to published rates", kind: "changed" },
  "rate.delete": { label: "Deleted an exchange rate", kind: "deleted", restorable: true },
  "currency.follow": { label: "Followed a currency", kind: "added" },
  "currency.unfollow": { label: "Stopped following a currency", kind: "deleted" },

  "settings.setup": { label: "Set up the workspace", kind: "added" },
  "settings.edit": { label: "Changed the settings", kind: "changed" },
  "settings.currency": { label: "Changed the base currency", kind: "changed" },
  "member.invite": { label: "Invited someone", kind: "added" },
  "member.role": { label: "Changed what a member can do", kind: "changed" },
  "member.join": { label: "Joined the workspace", kind: "added" },
  "member.leave": { label: "Left the workspace", kind: "deleted" },
  "member.owner": { label: "Handed over the workspace", kind: "changed" },
  "member.remove": { label: "Removed a member", kind: "deleted" },

  "backup.restore": { label: "Replaced everything with a backup", kind: "restored" },
  "backup.merge": { label: "Copied parts of a backup", kind: "added" },
  restore: { label: "Restored", kind: "restored" },

  export: { label: "Downloaded data", kind: "access" },
  "access.signin": { label: "Signed in", kind: "access" },
  "access.password": { label: "Changed their password", kind: "access" },
  "access.twofactor-on": { label: "Turned on two-factor sign-in", kind: "access" },
  "access.twofactor-off": { label: "Turned off two-factor sign-in", kind: "access" },
  "access.passkey-add": { label: "Added a passkey", kind: "access" },
  "access.passkey-delete": { label: "Deleted a passkey", kind: "access" },
  "access.signin-failed": { label: "Failed sign-in attempt", kind: "access" },
  "access.password-reset": { label: "Asked to reset the password", kind: "access" },
  "access.signout-device": { label: "Signed out a device", kind: "access" },
  "access.signout-others": { label: "Signed out other devices", kind: "access" },

  "access.signup-open": { label: "Let anyone sign up", kind: "access" },
  "access.signup-closed": { label: "Closed sign-up", kind: "access" },

  /** Nobody named it: changed straight in the database. */
  outside: { label: "Changed outside the app", kind: "changed" },
} satisfies Record<string, { label: string; many?: string; kind: AuditKind; restorable?: boolean }>;

export type AuditAction = keyof typeof auditActions;

/** What a line of the log is about, for its "Type" filter: the first part of its action. */
export const auditSubjects = {
  transaction: { label: "Transactions", actions: ["transaction", "bill", "file"], tables: ["finance_entry", "finance_document", "finance_posting", "finance_entry_tag", "finance_attachment"] },
  account: { label: "Accounts", actions: ["account", "reconciliation"], tables: ["finance_account", "finance_reconciliation"] },
  category: { label: "Categories", actions: ["category"], tables: ["finance_account"] },
  recurring: { label: "Recurring", actions: ["recurring"], tables: ["finance_recurring"] },
  budget: { label: "Budgets", actions: ["budget"], tables: ["finance_budget"] },
  goal: { label: "Goals", actions: ["goal"], tables: ["finance_goal"] },
  payee: { label: "Payees", actions: ["payee"], tables: ["finance_payee"] },
  tag: { label: "Tags", actions: ["tag"], tables: ["finance_tag"] },
  rule: { label: "Rules", actions: ["rule"], tables: ["finance_rule"] },
  rate: { label: "Exchange rates", actions: ["rate", "currency"], tables: ["finance_rate", "finance_watched_currency"] },
  settings: { label: "Workspace and backups", actions: ["settings", "member", "backup"], tables: ["finance_workspace", "finance_settings", "finance_member"] },
  access: { label: "Sign-ins and downloads", actions: ["access", "export"], tables: [] },
} as const satisfies Record<string, { label: string; actions: string[]; tables: string[] }>;
export type AuditSubject = keyof typeof auditSubjects;

export const auditKinds: Record<AuditKind, string> = {
  added: "Added",
  changed: "Changed",
  deleted: "Deleted",
  restored: "Restored",
  access: "Signed in or downloaded",
};

/** What an event keeps besides its changes. */
export type AuditDetail = {
  /** A download: what, and in which format. */
  what?: string;
  format?: string;
  /** A sign-in: the browser and system, and where from. */
  device?: string;
  ip?: string;
  /** The last failed attempt or reset request listed for an hour. */
  more?: boolean;
  /** A restore: the event whose deleted items came back. */
  event?: number;
};

/** One changed row as the log keeps it. */
export type AuditChange = {
  table: string;
  rowId: string;
  itemId: string;
  label: string | null;
  derived: boolean;
  before: AuditRecord | null;
  after: AuditRecord | null;
};
export type AuditRecord = Record<string, unknown>;

/**
 * What an event did to each row in the end: how it was before the first change and after the last.
 * A row that was added and removed again, or put back as it was, is left out.
 */
export function netChanges<T extends AuditChange>(changes: T[]): T[] {
  const rows = new Map<string, T>();
  for (const change of changes) {
    const key = `${change.table} ${change.rowId}`;
    const first = rows.get(key);
    rows.set(key, first ? { ...change, label: change.label ?? first.label, derived: first.derived && change.derived, before: first.before } : change);
  }
  return [...rows.values()].filter(({ before, after }) => JSON.stringify(before) !== JSON.stringify(after));
}

export const canRestore = (action: AuditAction) => "restorable" in auditActions[action];
