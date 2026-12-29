/** Decimals a stored rate keeps. */
export const RATE_DECIMALS = 20;

/**
 * A rate as typed, turned into what is stored: the value of 1 unit of the foreign currency in the
 * base currency. `perBase` means it was typed the other way round (1 base = ? foreign); that is
 * divided exactly, as a rate a few digits short is cents off on a large amount.
 */
export function storedRate(typed: string, perBase = false) {
  const value = typed.replace(",", ".");
  if (!perBase) return value;
  const [whole, fraction = ""] = value.split(".");
  const typedDigits = BigInt(whole + fraction);
  const one = 10n ** BigInt(RATE_DECIMALS + fraction.length);
  const digits = ((one + typedDigits / 2n) / typedDigits).toString().padStart(RATE_DECIMALS + 1, "0");
  return `${digits.slice(0, -RATE_DECIMALS)}.${digits.slice(-RATE_DECIMALS)}`;
}

/** A number written out in full: 6.1162e-5 as "0.000061162", with the digits it was given in and no others. */
export function plainDecimal(value: number) {
  const [digits, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = digits.split(".");
  const shift = Number(exponent);
  if (shift < 0) {
    const all = (whole + fraction).padStart(whole.length + fraction.length - shift, "0");
    const point = all.length - fraction.length + shift;
    return `${all.slice(0, point)}.${all.slice(point)}`;
  }
  const all = whole + fraction.padEnd(shift, "0");
  const rest = all.slice(whole.length + shift);
  return all.slice(0, whole.length + shift) + (rest ? `.${rest}` : "");
}

export type DatedRate = {
  date: string;
  rate: string;
  source?: "auto" | "manual";
  buyRate?: string | null;
  endDate?: string | null;
};

/**
 * The rate in force on `day`. The latest manual rate on or before it wins until it is ended;
 * otherwise the latest fetched one, or the earliest of all for a day before any. `history` is
 * sorted oldest first.
 */
export function rateOn(history: DatedRate[], day: string): DatedRate | undefined {
  const manual = history.findLast((entry) => entry.source === "manual" && entry.date <= day);
  if (manual && (!manual.endDate || day < manual.endDate)) return manual;
  const fetched = history.filter((entry) => entry.source !== "manual");
  return (
    fetched.findLast((entry) => entry.date <= day) ??
    fetched[0] ??
    history.findLast((entry) => entry.date <= day) ??
    history[0]
  );
}
