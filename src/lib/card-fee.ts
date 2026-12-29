import { convert, parseAmount, toInputValue } from "@/lib/money";
import type { SplitLine } from "@/lib/splits";

/** What a card charges on top of a payment, such as 0.9% abroad, and the category it goes on. */
export type CardFee = { percent: string; category?: { id: string; name: string } };

/** The fee on an amount, to a whole coin: 0.9% of 9.99 is 0.09. */
export const feeOn = (units: bigint, percent: string, currency: string) => convert(units, percent, currency, "100");

/** "Fees & charges", or one that is plainly for the bank's or card's own fees ("Bank charges"). */
export function feeCategory<T extends { id: string; name: string }>(categories: T[]) {
  const named = (pattern: RegExp) => categories.find((category) => pattern.test(category.name.trim()));
  return named(/^fees & charges$/i) ?? named(/^((bank|card|transaction) )?(fees?|charges|costs)$/i);
}

/** The fee to offer for a payment from `account`; none when one of its categories is for fees already. */
export function offeredFee(
  account: { cardFee?: string | null } | undefined,
  categories: { id: string; name: string }[],
  chosen: (string | undefined)[],
): CardFee | undefined {
  if (!account?.cardFee || !/[1-9]/.test(account.cardFee)) return undefined;
  const category = feeCategory(categories);
  return category && chosen.includes(category.id) ? undefined : { percent: account.cardFee, category };
}

type Payment = { amount: string; accountAmount?: string; categoryId?: string; splits?: SplitLine[] };

/**
 * A payment as typed, with the card's fee on top: on a line of its own when there is a category
 * for fees, else with the first line. Paid in another currency, the card's side grows too.
 */
export function withCardFee<T extends Payment>(payment: T, fee: CardFee, currency: string, accountCurrency = currency): T {
  const amount = parseAmount(payment.amount, currency);
  if (amount === null) return payment;
  const extra = feeOn(amount, fee.percent, currency);
  const charged = accountCurrency === currency ? null : parseAmount(payment.accountAmount ?? "", accountCurrency);
  const total = {
    ...payment,
    amount: toInputValue(amount + extra),
    ...(charged === null ? undefined : { accountAmount: toInputValue(charged + feeOn(charged, fee.percent, accountCurrency)) }),
  };
  if (extra === 0n) return total;

  const [first, ...rest] = payment.splits?.length ? payment.splits : [{ categoryId: payment.categoryId ?? "", amount: payment.amount }];
  if (fee.category) {
    return { ...total, categoryId: "", splits: [first, ...rest, { categoryId: fee.category.id, amount: toInputValue(extra) }] };
  }
  if (rest.length === 0) return total;
  return { ...total, splits: [{ ...first, amount: toInputValue((parseAmount(first.amount, currency) ?? 0n) + extra) }, ...rest] };
}
