import { describe, expect, it } from "vitest";

import { standardFormat } from "./format";
import { convert, isTooLarge, parseAmount, roundMoney, toInputValue, toUnits } from "./money";

const units = (text: string) => BigInt(text.replace(".", ""));

describe("parseAmount", () => {
  it.each([
    ["12", "12.0000"],
    ["12.5", "12.5000"],
    ["12,50", "12.5000"],
    ["1.234,56", "1234.5600"],
    ["1,234.56", "1234.5600"],
    ["1.234.567", "1234567.0000"],
    ["1,234,567.8", "1234567.8000"],
    ["1 234,5", "1234.5000"],
    ["€ 12", "12.0000"],
    ["-5.25", "-5.2500"],
  ])("reads %s", (input, expected) => {
    expect(parseAmount(input, "EUR")).toBe(units(expected));
  });

  it.each(["10.999", "75.125", "1.234", "1,234", "1.23.45", "12,34.5", "1,2,3", "12.", "abc", ""])(
    "refuses %s in euros instead of guessing",
    (input) => {
      expect(parseAmount(input, "EUR")).toBeNull();
    },
  );

  it("follows the currency's decimals", () => {
    expect(parseAmount("10.999", "KWD")).toBe(units("10.9990"));
    expect(parseAmount("10.9999", "KWD")).toBeNull();
    expect(parseAmount("1234", "JPY")).toBe(units("1234.0000"));
    expect(parseAmount("12.5", "JPY")).toBeNull();
  });

  it("reads back what it puts in a field", () => {
    expect(parseAmount(toInputValue("1234.5000"), "EUR")).toBe(units("1234.5000"));
  });

  it("says why, and shows what will be saved", () => {
    expect(standardFormat.amountError("10.999", "EUR")).toContain("2 decimals");
    expect(standardFormat.amountHint("1.234,5", "EUR")).toBe("= €1,234.50");
  });
});

describe("parseAmount with a leading separator", () => {
  it("reads .5 as a half, never as five", () => {
    expect(parseAmount(".5", "EUR")).toBe(toUnits("0.5"));
    expect(parseAmount(",50", "EUR")).toBe(toUnits("0.5"));
    expect(parseAmount("-.5", "EUR")).toBe(toUnits("-0.5"));
    expect(parseAmount("€ .5", "EUR")).toBe(toUnits("0.5"));
    expect(parseAmount(".500", "EUR")).toBeNull();
  });

  it("drops a currency symbol or the field's own code, and nothing else", () => {
    expect(parseAmount("€12", "EUR")).toBe(toUnits("12"));
    expect(parseAmount("12 eur", "EUR")).toBe(toUnits("12"));
    expect(parseAmount("Rs.5", "EUR")).toBeNull();
    expect(parseAmount("abc12", "EUR")).toBeNull();
    expect(standardFormat.amountError("abc", "SRD")).toBe("“abc” is not a number");
    expect(parseAmount("SRD 1.234,56", "SRD")).toBe(toUnits("1234.56"));
  });
});

describe("amounts that are shown", () => {
  it("rounds to the currency's coin, away from zero at half", () => {
    expect([roundMoney(12_350n, "EUR"), roundMoney(-12_350n, "EUR"), roundMoney(15_000n, "JPY")]).toEqual([12_400n, -12_400n, 20_000n]);
  });

  it("writes no minus on nothing", () => {
    expect(standardFormat.money(-49n, "EUR")).toBe("€0.00");
  });

  it("rounds a conversion once: just under half a cent is not a cent", () => {
    // 0.0499 x 0.0999 = 0.00498501: to four decimals first it would be 0.0050, and then a cent.
    expect(convert(499n, "0.0999", "EUR")).toBe(0n);
    expect(convert(toUnits("1000000000"), "1", "EUR", "16350")).toBe(toUnits("61162.08"));
    expect(convert(toUnits("-499.99"), "37.5", "SRD")).toBe(toUnits("-18749.63"));
    expect(convert(toUnits("123457"), "0.2405", "JPY")).toBe(toUnits("29691"));
  });

  it("refuses more than can be kept", () => {
    expect(parseAmount("999999999999999.99", "EUR")).toBe(toUnits("999999999999999.99"));
    expect(parseAmount("1000000000000000", "EUR")).toBeNull();
    expect(standardFormat.amountError("1.000.000.000.000.000", "EUR")).toBe("That amount is too large");
    expect(isTooLarge("12,50")).toBe(false);
  });
});
