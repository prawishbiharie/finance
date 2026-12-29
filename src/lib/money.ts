/**
 * Exact money maths. Amounts travel as decimal strings ("12.3400", what Postgres numeric
 * returns) and are computed as bigint "units" of 1/10,000. Never use JS floats for money.
 * Safe to import anywhere (client and server).
 */

import { siteConfig } from "@/config/site";

export const SCALE = 4;
const FACTOR = BigInt(10 ** SCALE);
/** Amounts stay below this (15 digits): more is a slip, or an account number, and would not fit the database. */
const TOO_LARGE = 10n ** 15n * FACTOR;

/** Decimal string -> units. Throws on malformed input; use `parseAmount` for user input. */
export function toUnits(value: string | number | bigint): bigint {
  if (typeof value === "bigint") return value * FACTOR;
  const text = typeof value === "number" ? value.toFixed(SCALE) : value.trim();
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error(`Invalid amount: ${value}`);
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > SCALE && /[1-9]/.test(fraction.slice(SCALE))) {
    throw new Error(`Too many decimals: ${value}`);
  }
  const units = BigInt(whole) * FACTOR + BigInt(fraction.slice(0, SCALE).padEnd(SCALE, "0"));
  return sign ? -units : units;
}

/** Units -> decimal string with 4 decimals, as stored in Postgres. */
export function fromUnits(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / FACTOR;
  const fraction = (abs % FACTOR).toString().padStart(SCALE, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** How many decimals a currency has: 2 for EUR, 0 for JPY, 3 for KWD. */
export function currencyDecimals(currency: string) {
  return new Intl.NumberFormat(siteConfig.locale, { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

/** "1.234.567" or "1 234": groups of three after a first group of up to three. */
function isGrouped(integer: string, separator: string) {
  return new RegExp(`^-?\\d{1,3}(\\${separator}\\d{3})+$`).test(integer);
}

/**
 * Takes away what may stand around a number: a currency symbol, and the code of the field's own
 * currency. Anything else ("abc12", "Rs.5") stays, so the input is refused instead of guessed at.
 */
export function stripCurrency(input: string, currency?: string) {
  let text = input.replace(/\p{Sc}/gu, "").trim();
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    text = text.replace(new RegExp(`^${currency}(?![a-z])|(?<![a-z])${currency}$`, "i"), "");
  }
  return text.replace(/[\s'’]/g, "").replace(/^\+/, "");
}

/**
 * Parser for what people type: "12", "12.5", "12,50", "1.234,56", "1,234.56", "1.234.567",
 * "€ 12", ".5". A single "." or "," is always the decimal point; thousands are only read when the
 * number can't mean anything else. Never guesses: more decimals than the currency has (without
 * a currency, more than 4) gives null, so "10.999" is refused in euros rather than read as
 * 10999. Returns units, or null when it is not an amount.
 */
export function parseAmount(input: string, currency?: string): bigint | null {
  const units = readAmount(input, currency);
  return units === null || large(units) ? null : units;
}

const large = (units: bigint) => units >= TOO_LARGE || units <= -TOO_LARGE;

/** A number, but more than can be kept. */
export function isTooLarge(input: string) {
  const units = readAmount(input);
  return units !== null && large(units);
}

function readAmount(input: string, currency?: string): bigint | null {
  // A leading separator belongs to the number: ".5" is a half, never 5.
  const text = stripCurrency(input, currency).replace(/^(-?)(?=[.,])/, "$10");
  if (!text) return null;
  const maxDecimals = currency && isCurrency(currency) ? currencyDecimals(currency) : SCALE;
  const separators = [".", ","].filter((separator) => text.includes(separator));
  let integer = text;
  let decimals = "";

  if (separators.length > 0) {
    const last = text[Math.max(text.lastIndexOf("."), text.lastIndexOf(","))];
    const repeated = text.split(last).length > 2;
    if (separators.length === 1 && repeated) {
      // "1.234.567": only grouping makes sense.
      if (!isGrouped(text, last)) return null;
      integer = text.split(last).join("");
    } else {
      if (repeated) return null;
      [integer, decimals] = text.split(last);
      const other = last === "." ? "," : ".";
      if (integer.includes(other)) {
        if (!isGrouped(integer, other)) return null;
        integer = integer.split(other).join("");
      }
      if (decimals.length === 0 || decimals.length > maxDecimals) return null;
    }
  }

  if (!/^-?\d+$/.test(integer) || !/^\d*$/.test(decimals)) return null;
  try {
    return toUnits(decimals ? `${integer}.${decimals}` : integer);
  } catch {
    return null;
  }
}

/** Ratio helper for currency conversion: round(units * numerator / denominator), half away from zero. */
export function scale(units: bigint, numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new Error("Division by zero");
  const product = units * numerator;
  const quotient = product / denominator;
  const remainder = product % denominator;
  const negative = product < 0n !== denominator < 0n;
  const absRemainder2 = (remainder < 0n ? -remainder : remainder) * 2n;
  const absDenominator = denominator < 0n ? -denominator : denominator;
  if (absRemainder2 >= absDenominator) return negative ? quotient - 1n : quotient + 1n;
  return quotient;
}

/**
 * To the currency's smallest coin, half away from zero. Every converted amount is rounded this way
 * before it is added to anything, so that a total is exactly the sum of the figures listed under it.
 */
export function roundMoney(units: bigint, currency: string): bigint {
  return scaleTo(units, 1n, 1n, currency);
}

/** `scale`, straight to a whole coin of `currency`: rounding twice can end a coin too high. */
function scaleTo(units: bigint, numerator: bigint, denominator: bigint, currency: string) {
  const coin = smallestCoin(currency);
  return scale(units, numerator, denominator * coin) * coin;
}

/** The smallest amount a currency has, in units: a cent, or a whole yen. */
export function smallestCoin(currency: string) {
  return 10n ** BigInt(SCALE - Math.min(SCALE, currencyDecimals(currency)));
}

/** A decimal string as a fraction: "37.34" is 3734 / 100. */
function fractionOf(rate: string) {
  const [whole, fraction = ""] = rate.split(".");
  return { numerator: BigInt(whole + fraction), denominator: 10n ** BigInt(fraction.length) };
}

/**
 * An amount in `currency`, at a decimal-string rate (1 from = `rate` to). With `per`, what one
 * of the target is worth on the same scale, it goes through a third currency: units × rate ÷ per.
 */
export function convert(units: bigint, rate: string, currency: string, per = "1"): bigint {
  const [by, over] = [fractionOf(rate), fractionOf(per)];
  return scaleTo(units, by.numerator * over.denominator, by.denominator * over.numerator, currency);
}

/** Plain number without currency symbol ("1234.50"), written one way for everyone. `Format.input` is for fields. */
export function toInputValue(value: string | bigint) {
  const text = fromUnits(typeof value === "bigint" ? value : toUnits(value));
  // Money reads as money: "44.50", not "44.5".
  return text.replace(/\.?0+$/, "").replace(/(\.\d)$/, "$10");
}

/* ----------------------------- Currencies ----------------------------- */

/** ISO 4217 codes the runtime knows, with names ("EUR", "Euro"). */
export function currencyOptions() {
  const names = new Intl.DisplayNames([siteConfig.locale], { type: "currency" });
  return Intl.supportedValuesOf("currency").map((code) => ({ value: code, label: `${code} · ${names.of(code) ?? code}` }));
}

export function isCurrency(code: string) {
  return /^[A-Z]{3}$/.test(code) && Intl.supportedValuesOf("currency").includes(code);
}
