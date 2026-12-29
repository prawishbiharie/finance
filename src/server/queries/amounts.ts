import "server-only";

/** Per-currency amounts, e.g. a multi-currency balance. */
export type Amounts = Map<string, bigint>;

export function addTo(amounts: Amounts, currency: string, units: bigint) {
  amounts.set(currency, (amounts.get(currency) ?? 0n) + units);
}
