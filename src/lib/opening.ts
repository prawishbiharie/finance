/**
 * An opening balance is what the bank said an account held on one day, so it already includes
 * everything that happened up to then. Transactions recorded from before that day can be part of
 * it: the opening entry is then what is left of the stated balance, dated before them.
 */

type Account = { id: string; balanceDate?: string | null };

/** Those of the given accounts whose stated balance covers `date`. */
export function coveredByBalance<T extends Account>(accounts: (T | undefined)[], date: string | undefined) {
  return accounts.filter((account): account is T => Boolean(date && account?.balanceDate && date <= account.balanceDate));
}

/**
 * Whether a transaction is part of those balances when nobody said so: one from an earlier day is.
 * On the day itself it came after the balance was typed in, so it counts on top.
 */
export function includedByDefault(accounts: (Account | undefined)[], date: string | undefined) {
  return coveredByBalance(accounts, date).some((account) => date! < account.balanceDate!);
}

/**
 * The opening entry of one account: `stated` less the transactions the statement covered, on
 * `balanceDate` or the day before the oldest of them. Amounts are debit-positive units.
 */
export function openingFor(stated: bigint, balanceDate: string, covered: { date: string; amount: bigint }[]) {
  let amount = stated;
  let date = balanceDate;
  for (const line of covered) {
    amount -= line.amount;
    const dayBefore = new Date(Date.parse(line.date) - 86_400_000).toISOString().slice(0, 10);
    if (dayBefore < date) date = dayBefore;
  }
  return { amount, date };
}
