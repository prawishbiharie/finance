import { convert, fromUnits, parseAmount } from "@/lib/money";

/** One transaction rule, as forms and the server use it. */
export type Rule = {
  id: string;
  match: string;
  type: "expense" | "income";
  /** Only above this amount in the base currency, when set. */
  amountOver: string | null;
  categoryId: string | null;
  tagId: string | null;
  payee: string | null;
  /** Off when false. */
  enabled: boolean;
};

export type RuleSubject = {
  type: "expense" | "income";
  payee?: string;
  /** The payee as the bank wrote it, when it goes by another name here. */
  written?: string;
  description?: string;
  /** In the base currency. Without it (no exchange rate), rules that look at the amount don't apply. */
  amount?: string;
};

/** A typed amount in the base currency, given what 1 of each other currency is worth in it. */
export function amountInBase(amount: string | undefined, currency: string, baseCurrency: string, rates: Record<string, string>) {
  if (currency === baseCurrency) return amount;
  const units = parseAmount(amount ?? "", currency);
  const rate = rates[currency];
  return units !== null && rate ? fromUnits(convert(units, rate, baseCurrency)) : undefined;
}

function matches(rule: Rule, subject: RuleSubject) {
  if (!rule.enabled || rule.type !== subject.type) return false;
  const needle = rule.match.toLowerCase();
  if (![subject.payee, subject.written, subject.description].some((value) => value?.toLowerCase().includes(needle))) return false;
  if (!rule.amountOver) return true;
  const amount = parseAmount(subject.amount ?? "");
  const floor = parseAmount(rule.amountOver);
  return amount !== null && floor !== null && amount > floor;
}

/**
 * What the rules make of a transaction. They apply in order, so a later rule's category or payee
 * wins; tags add up. Every rule looks at the text as it came in, not at an earlier rule's payee.
 */
export function applyRules(rules: Rule[], subject: RuleSubject) {
  let categoryId: string | undefined;
  let payee: string | undefined;
  const tagIds = new Set<string>();
  for (const rule of rules) {
    if (!matches(rule, subject)) continue;
    categoryId = rule.categoryId ?? categoryId;
    payee = rule.payee ?? payee;
    if (rule.tagId) tagIds.add(rule.tagId);
  }
  return { categoryId, payee, tagIds: [...tagIds] };
}
