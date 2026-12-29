/**
 * Comparing an account with its bank statement. Amounts are debit-positive units, as postings are.
 */
export type StatementLine = { entryId: string; date: string; amount: bigint };

/**
 * What the statement of `date` should say: everything recorded up to then, less what the bank
 * doesn't show yet.
 */
export function expectedBalance(lines: StatementLine[], date: string, pending: Iterable<string>) {
  const skip = new Set(pending);
  return lines.reduce((sum, line) => (line.date <= date && !skip.has(line.entryId) ? sum + line.amount : sum), 0n);
}
