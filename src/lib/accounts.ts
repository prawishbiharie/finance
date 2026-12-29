import type { AccountKind, AccountType } from "@/db/schema/ledger";
import type { WorkspaceStart } from "@/lib/workspaces";

/**
 * What each account kind means. Safe to import anywhere.
 *
 * - money:    where money actually sits or is owed (bank, card…). Fixed currency.
 * - category: what money is for (groceries, salary). Any currency.
 * - system:   created by setup and used by the app (payables, receivables, opening balances).
 */
export type AccountGroup = "money" | "category" | "system";

export const accountKinds: Record<
  AccountKind,
  { label: string; type: AccountType; group: AccountGroup; description: string }
> = {
  bank: { label: "Bank account", type: "asset", group: "money", description: "Checking or current account" },
  cash: { label: "Cash", type: "asset", group: "money", description: "Wallet, petty cash" },
  savings: { label: "Savings", type: "asset", group: "money", description: "Savings or deposit account" },
  investment: { label: "Investment", type: "asset", group: "money", description: "Brokerage, pension, crypto" },
  card: { label: "Credit card", type: "liability", group: "money", description: "Balance you owe on a card" },
  prepaid: { label: "Prepaid card", type: "asset", group: "money", description: "A card you top up" },
  loan: { label: "Loan", type: "liability", group: "money", description: "Mortgage, car or personal loan" },
  receivable: { label: "Receivables", type: "asset", group: "system", description: "Money owed to you" },
  payable: { label: "Payables", type: "liability", group: "system", description: "Bills you still have to pay" },
  equity: { label: "Equity", type: "equity", group: "system", description: "Opening balances" },
  income: { label: "Income category", type: "income", group: "category", description: "Where money comes from" },
  expense: { label: "Expense category", type: "expense", group: "category", description: "What money is spent on" },
};

export const moneyKinds = (Object.keys(accountKinds) as AccountKind[]).filter((k) => accountKinds[k].group === "money");
export const categoryKinds: AccountKind[] = ["expense", "income"];

/** Kinds a person can create (system accounts come from setup). */
export const creatableKinds = [...moneyKinds, ...categoryKinds];

/**
 * Postings are stored debit-positive. Shown balances flip credit-normal accounts so a card
 * you owe 500 on shows 500, and salary earned shows as a positive income.
 */
export function displaySign(type: AccountType): 1n | -1n {
  return type === "asset" || type === "expense" ? 1n : -1n;
}

/** The icons a category can have. */
export const categoryIcons = [
  "💵", "💼", "🏦", "🎁", "💰", "🛒", "🏠", "💡", "🚆", "💊", "☂️", "📺", "🍽️", "🛍️", "✈️", "🧾", "🏷️", "🐾", "🎓", "👶", "🎮", "🏋️", "📱", "🚗", "⛽", "🧰", "❤️", "🎬", "☕", "👕", "💻", "📚", "🎨",
];

/** A category's own icon, or a plain one when none was chosen. */
export function categoryIcon(icon: string | null | undefined, kind: AccountKind) {
  return icon || (kind === "income" ? "💰" : "🏷️");
}

/** How many chart colours there are for expense and for income categories. */
export const categoryColorCount = { expense: 12, income: 5 } as const;

/** The colour for a new category: the one fewest categories of its kind use. */
export function nextCategoryColor(kind: "expense" | "income", used: (number | null)[]) {
  const counts = Array.from({ length: categoryColorCount[kind] }, (_, i) => used.filter((c) => c === i + 1).length);
  return counts.indexOf(Math.min(...counts)) + 1;
}

type StartAccount = { name: string; kind: AccountKind; system?: boolean; icon?: string; color?: number };

/** What every workspace has from the start; the app needs the last three. */
const basics: StartAccount[] = [
  { name: "Cash", kind: "cash" },
  { name: "Payables", kind: "payable", system: true },
  { name: "Receivables", kind: "receivable", system: true },
  { name: "Opening balances", kind: "equity", system: true },
];

const personal: StartAccount[] = [
  { name: "Salary", kind: "income", icon: "💵", color: 1 },
  { name: "Freelance", kind: "income", icon: "💼", color: 2 },
  { name: "Interest", kind: "income", icon: "🏦", color: 3 },
  { name: "Gifts received", kind: "income", icon: "🎁", color: 4 },
  { name: "Other income", kind: "income", icon: "💰", color: 5 },
  { name: "Groceries", kind: "expense", icon: "🛒", color: 2 },
  { name: "Housing", kind: "expense", icon: "🏠", color: 1 },
  { name: "Utilities", kind: "expense", icon: "💡", color: 4 },
  { name: "Transport", kind: "expense", icon: "🚆", color: 6 },
  { name: "Health", kind: "expense", icon: "💊", color: 8 },
  { name: "Insurance", kind: "expense", icon: "☂️", color: 10 },
  { name: "Subscriptions", kind: "expense", icon: "📺", color: 7 },
  { name: "Eating out", kind: "expense", icon: "🍽️", color: 5 },
  { name: "Shopping", kind: "expense", icon: "🛍️", color: 9 },
  { name: "Travel", kind: "expense", icon: "✈️", color: 3 },
  { name: "Fees & charges", kind: "expense", icon: "🧾", color: 11 },
  { name: "Other expenses", kind: "expense", icon: "🏷️", color: 12 },
];

const business: StartAccount[] = [
  { name: "Sales", kind: "income", icon: "💵", color: 1 },
  { name: "Services", kind: "income", icon: "💼", color: 2 },
  { name: "Interest", kind: "income", icon: "🏦", color: 3 },
  { name: "Other income", kind: "income", icon: "💰", color: 5 },
  { name: "Rent & utilities", kind: "expense", icon: "🏢", color: 1 },
  { name: "Stock & materials", kind: "expense", icon: "📦", color: 2 },
  { name: "Travel", kind: "expense", icon: "✈️", color: 3 },
  { name: "Equipment", kind: "expense", icon: "🖨️", color: 4 },
  { name: "Marketing", kind: "expense", icon: "📣", color: 5 },
  { name: "Wages", kind: "expense", icon: "👥", color: 6 },
  { name: "Software", kind: "expense", icon: "💻", color: 7 },
  { name: "Professional services", kind: "expense", icon: "🤝", color: 8 },
  { name: "Taxes", kind: "expense", icon: "🏛️", color: 9 },
  { name: "Insurance", kind: "expense", icon: "☂️", color: 10 },
  { name: "Fees & charges", kind: "expense", icon: "🧾", color: 11 },
  { name: "Other expenses", kind: "expense", icon: "🏷️", color: 12 },
];

/** The accounts and categories a new workspace gets. Rename or archive freely afterwards. A copy brings its own categories. */
export const startAccounts = {
  personal: [...basics, ...personal],
  business: [...basics, ...business],
  copy: basics,
} satisfies Record<WorkspaceStart, StartAccount[]>;

type Named = { id: string; name: string; currency: string | null };

/** Whether two accounts may not both be called that: capitals don't count, two different currencies do. */
export function sameName(a: Omit<Named, "id">, b: Omit<Named, "id">) {
  return a.name.toLowerCase() === b.name.toLowerCase() && (!a.currency || !b.currency || a.currency === b.currency);
}

/** The name as lists show it: with its currency when another of `all` has the same one. */
export function displayName(account: Named, all: Named[]) {
  const twin = account.currency && all.some((other) => other.id !== account.id && other.name.toLowerCase() === account.name.toLowerCase());
  return twin ? `${account.name} · ${account.currency}` : account.name;
}
