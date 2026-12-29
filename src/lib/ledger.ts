/**
 * Pure double-entry rules: turn a simple action ("I spent 12 on groceries from my card")
 * into balanced postings. No database access, so every rule is easy to reason about.
 *
 * Sign convention: amount > 0 is a debit, amount < 0 a credit.
 *   expense paid       Dr category        Cr money account
 *   expense unpaid     Dr category        Cr payables   (document)
 *   income received    Dr money account   Cr category
 *   income unpaid      Dr receivables     Cr category   (document)
 *   refund             Dr money account   Cr expense category
 *   transfer           Dr to-account      Cr from-account
 *   payment of a bill  Dr payables        Cr money account   (document)
 *   receipt of income  Dr money account   Cr receivables     (document)
 *   opening balance    Dr/Cr account      Cr/Dr opening balances
 */

import { moneyKinds } from "@/lib/accounts";
import { fromUnits } from "@/lib/money";
import type { AccountKind, AccountType, EntryKind } from "@/db/schema/ledger";

export class LedgerError extends Error {}

export type LedgerAccount = {
  id: string;
  name: string;
  kind: AccountKind;
  type: AccountType;
  currency: string | null;
};

export type PostingDraft = {
  accountId: string;
  amount: bigint;
  currency: string;
  /** Same value in the entry currency. */
  weight: bigint;
  documentId?: string;
};

export type EntryDraft = {
  kind: EntryKind;
  /** Currency the weights are in. */
  currency: string;
  postings: PostingDraft[];
};

function line(account: LedgerAccount, amount: bigint, currency: string, weight: bigint, documentId?: string): PostingDraft {
  if (amount === 0n) throw new LedgerError("Amounts must not be zero.");
  if (account.currency && account.currency !== currency) {
    throw new LedgerError(`${account.name} holds ${account.currency}, not ${currency}.`);
  }
  if ((amount > 0n) !== (weight > 0n)) throw new LedgerError("Converted amounts must have the same sign.");
  return { accountId: account.id, amount, currency, weight, documentId };
}

function expectKind(account: LedgerAccount, kinds: AccountKind[], role: string) {
  if (!kinds.includes(account.kind)) throw new LedgerError(`${account.name} cannot be used as ${role}.`);
}

/**
 * The amount as it lands on a money account. When the account's currency differs from the
 * transaction currency, the caller must say what was actually charged/received there.
 */
function onAccount(account: LedgerAccount, amount: bigint, currency: string, accountAmount?: bigint) {
  const accountCurrency = account.currency ?? currency;
  if (accountCurrency === currency) return { amount, currency };
  if (!accountAmount || accountAmount <= 0n) {
    throw new LedgerError(`Enter the amount in ${accountCurrency} that ${account.name} was charged or credited.`);
  }
  return { amount: accountAmount, currency: accountCurrency };
}

export function assertBalanced(draft: EntryDraft) {
  if (draft.postings.length < 2) throw new LedgerError("An entry needs at least two lines.");
  const total = draft.postings.reduce((sum, p) => sum + p.weight, 0n);
  if (total !== 0n) throw new LedgerError(`Entry does not balance (off by ${fromUnits(total)} ${draft.currency}).`);
  for (const posting of draft.postings) {
    if (posting.currency === draft.currency && posting.amount !== posting.weight) {
      throw new LedgerError("Same-currency lines must weigh their own amount.");
    }
  }
  return draft;
}

/* ------------------------------------------------------------------ */

/** One category of an expense, income or refund, in the transaction currency. A split has several. */
export type CategoryLine = { category: LedgerAccount; amount: bigint };

/** Checks the lines and returns their total. Each category may appear once. */
function categoryTotal(lines: CategoryLine[], kind: "expense" | "income") {
  if (lines.length === 0) throw new LedgerError("Choose a category.");
  const seen = new Set<string>();
  let total = 0n;
  for (const { category, amount } of lines) {
    if (amount <= 0n) throw new LedgerError("Enter an amount above zero.");
    expectKind(category, [kind], kind === "expense" ? "an expense category" : "an income category");
    if (seen.has(category.id)) throw new LedgerError(`${category.name} is used twice; put it on one line.`);
    seen.add(category.id);
    total += amount;
  }
  return total;
}

type FlowInput = {
  currency: string;
  lines: CategoryLine[];
  documentId?: string;
} & (
  | { settled: true; account: LedgerAccount; accountAmount?: bigint }
  | { settled: false; openItems: LedgerAccount }
);

/** Money out: paid now from an account, or a payable (bill) to settle later. */
export function buildExpense(input: FlowInput): EntryDraft {
  const { currency, lines } = input;
  const total = categoryTotal(lines, "expense");
  const categories = lines.map(({ category, amount }) => line(category, amount, currency, amount));

  if (input.settled) {
    expectKind(input.account, moneyKinds, "the account it was paid from");
    const paid = onAccount(input.account, total, currency, input.accountAmount);
    return assertBalanced({
      kind: "expense",
      currency,
      postings: [...categories, line(input.account, -paid.amount, paid.currency, -total)],
    });
  }
  expectKind(input.openItems, ["payable"], "payables");
  if (!input.documentId) throw new LedgerError("A payable needs a document.");
  return assertBalanced({
    kind: "payable",
    currency,
    postings: [...categories, line(input.openItems, -total, currency, -total, input.documentId)],
  });
}

/** Money in: received now into an account, or a receivable to collect later. */
export function buildIncome(input: FlowInput): EntryDraft {
  const { currency, lines } = input;
  const total = categoryTotal(lines, "income");
  const categories = lines.map(({ category, amount }) => line(category, -amount, currency, -amount));

  if (input.settled) {
    expectKind(input.account, moneyKinds, "the account it was received in");
    const received = onAccount(input.account, total, currency, input.accountAmount);
    return assertBalanced({
      kind: "income",
      currency,
      postings: [line(input.account, received.amount, received.currency, total), ...categories],
    });
  }
  expectKind(input.openItems, ["receivable"], "receivables");
  if (!input.documentId) throw new LedgerError("A receivable needs a document.");
  return assertBalanced({
    kind: "receivable",
    currency,
    postings: [line(input.openItems, total, currency, total, input.documentId), ...categories],
  });
}

/**
 * Money back on something you bought: it lands in an account and lowers what the expense
 * categories spent, so reports and budgets net it out instead of counting it as income.
 */
export function buildRefund(input: {
  currency: string;
  lines: CategoryLine[];
  account: LedgerAccount;
  accountAmount?: bigint;
}): EntryDraft {
  const { currency, lines } = input;
  const total = categoryTotal(lines, "expense");
  expectKind(input.account, moneyKinds, "the account it was refunded to");
  const received = onAccount(input.account, total, currency, input.accountAmount);
  return assertBalanced({
    kind: "refund",
    currency,
    postings: [
      line(input.account, received.amount, received.currency, total),
      ...lines.map(({ category, amount }) => line(category, -amount, currency, -amount)),
    ],
  });
}

/** Move money between two of your own accounts (also: paying off a card, a loan repayment). */
export function buildTransfer(input: {
  from: LedgerAccount;
  to: LedgerAccount;
  amount: bigint;
  /** Required when the accounts hold different currencies. */
  toAmount?: bigint;
}): EntryDraft {
  const { from, to, amount } = input;
  if (amount <= 0n) throw new LedgerError("Enter an amount above zero.");
  if (from.id === to.id) throw new LedgerError("Choose two different accounts.");
  expectKind(from, moneyKinds, "the account to transfer from");
  expectKind(to, moneyKinds, "the account to transfer to");
  const currency = from.currency!;
  const received = onAccount(to, amount, currency, input.toAmount);
  return assertBalanced({
    kind: "transfer",
    currency,
    postings: [line(to, received.amount, received.currency, amount), line(from, -amount, currency, -amount)],
  });
}

/** Pay (part of) a payable, or collect (part of) a receivable. `amount` is in the document currency. */
export function buildSettlement(input: {
  documentKind: "payable" | "receivable";
  documentId: string;
  documentCurrency: string;
  openItems: LedgerAccount;
  account: LedgerAccount;
  amount: bigint;
  accountAmount?: bigint;
}): EntryDraft {
  const { documentKind, documentId, documentCurrency: currency, openItems, account, amount } = input;
  if (amount <= 0n) throw new LedgerError("Enter an amount above zero.");
  expectKind(openItems, [documentKind], documentKind === "payable" ? "payables" : "receivables");
  expectKind(account, moneyKinds, documentKind === "payable" ? "the account it was paid from" : "the account it was received in");
  const onMoney = onAccount(account, amount, currency, input.accountAmount);

  if (documentKind === "payable") {
    return assertBalanced({
      kind: "payment",
      currency,
      postings: [
        line(openItems, amount, currency, amount, documentId),
        line(account, -onMoney.amount, onMoney.currency, -amount),
      ],
    });
  }
  return assertBalanced({
    kind: "receipt",
    currency,
    postings: [
      line(account, onMoney.amount, onMoney.currency, amount),
      line(openItems, -amount, currency, -amount, documentId),
    ],
  });
}

/**
 * Starting balance of a money account. `balance` is what the account shows: money you have
 * for assets, money you owe for cards and loans. Negative assets (overdraft) are allowed.
 */
export function buildOpeningBalance(input: { account: LedgerAccount; equity: LedgerAccount; balance: bigint }): EntryDraft {
  const { account, equity, balance } = input;
  expectKind(account, moneyKinds, "a money account");
  expectKind(equity, ["equity"], "opening balances");
  const currency = account.currency!;
  const debit = account.type === "liability" ? -balance : balance;
  return assertBalanced({
    kind: "opening",
    currency,
    postings: [line(account, debit, currency, debit), line(equity, -debit, currency, -debit)],
  });
}
