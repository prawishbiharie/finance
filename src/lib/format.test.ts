import { afterEach, describe, expect, it } from "vitest";

import { currentFormat, dateFormats, formatFor, formatSettings, numberFormats, setCurrentFormat, standardFormat, type DateFormat, type NumberFormat } from "./format";
import { parseAmount } from "./money";
import { flowSchema } from "./schemas";

const numbers = Object.keys(numberFormats) as NumberFormat[];
const dates = Object.keys(dateFormats) as DateFormat[];
const withNumbers = (numberFormat: NumberFormat) => formatFor({ ...standardFormat.settings, numberFormat });
const withDates = (dateFormat: DateFormat) => formatFor({ ...standardFormat.settings, dateFormat });

const units = [0n, 1n, -1n, 49n, 50n, -4999n, 12_500n, 99_9999n, 12_345_600n, -12_345_600n, 1_234_567_8900n, 999_999_999_999_9900n];
const currencies = ["EUR", "USD", "SRD", "JPY", "KWD", "XAF"];

/** Writes another format's text the standard way: its marks swapped back, everything else as it is. */
const standardised = (text: string, numberFormat: NumberFormat) =>
  numberFormat === "comma-point" ? text : text.replace(/(?<=\d)[.,\u00a0](?=\d)/g, (mark) => (mark === numberFormats[numberFormat].group ? "," : "."));

describe("amounts", () => {
  it("have the marks that were chosen", () => {
    expect(numbers.map((key) => withNumbers(key).money("1234567.891", "EUR"))).toEqual(["€1,234,567.89", "€1.234.567,89", "€1\u00a0234\u00a0567,89"]);
    expect(numbers.map((key) => withNumbers(key).money(-12_500n, "USD", { sign: "exceptZero" }))).toEqual(["-$1.25", "-$1,25", "-$1,25"]);
    expect(numbers.map((key) => withNumbers(key).percent(1234.5))).toEqual(["1,234.5%", "1.234,5%", "1\u00a0234,5%"]);
    expect(numbers.map((key) => withNumbers(key).rate("39.91861"))).toEqual(["39.9186", "39,9186", "39,9186"]);
    expect(numbers.map((key) => withNumbers(key).count(1990))).toEqual(["1,990", "1.990", "1\u00a0990"]);
    expect(numbers.map((key) => withNumbers(key).axis("EUR", [0, 2500])(2500))).toEqual(["€2.5K", "€2,5K", "€2,5K"]);
  });

  it("are the same figure in every format", () => {
    for (const key of numbers)
      for (const currency of currencies)
        for (const value of units)
          for (const sign of ["auto", "always", "exceptZero", "never"] as const)
            expect(standardised(withNumbers(key).money(value, currency, { sign }), key)).toBe(standardFormat.money(value, currency, { sign }));
  });

  it("come back from a field as they went in", () => {
    for (const key of numbers) for (const value of units) expect(parseAmount(withNumbers(key).input(value))).toBe(value);
    expect(numbers.map((key) => withNumbers(key).input(12_345_000n))).toEqual(["1234.50", "1234,50", "1234,50"]);
  });

  it("can be typed the way they are shown", () => {
    for (const key of numbers)
      for (const value of [12_345_000n, 1_234_567_8900n, 5000n]) expect(parseAmount(withNumbers(key).money(value, "EUR").slice(1), "EUR"), key).toBe(value);
  });

  it("are explained with the marks that were chosen", () => {
    const format = withNumbers("point-comma");
    expect(format.amountHint("1234,5", "EUR")).toBe("= €1.234,50");
    expect(format.amountError("10,999", "EUR")).toBe("EUR has 2 decimals: type 1234 or 1234,50");
  });
});

describe("dates", () => {
  it("are written as chosen", () => {
    expect(dates.map((key) => withDates(key).date("2026-12-28"))).toEqual(Object.values(dateFormats));
    expect(dates.map((key) => withDates(key).date("2027-01-05"))).toEqual(["Jan 5, 2027", "5 Jan 2027", "05-01-2027", "01/05/2027", "2027-01-05"]);
  });

  it("name the month when they are short", () => {
    expect(dates.map((key) => withDates(key).shortDate("2026-12-05"))).toEqual(["Dec 5", "5 Dec", "5 Dec", "Dec 5", "Dec 5"]);
    expect(dates.map((key) => withDates(key).longDay("2026-12-28"))).toEqual([
      "Monday, December 28",
      "Monday 28 December",
      "Monday 28 December",
      "Monday, December 28",
      "Monday, December 28",
    ]);
  });

  it("are the day it was on the clocks of the time zone", () => {
    expect(withDates("dd-mm-yyyy").dateTime(new Date("2026-12-28T01:30:00Z"), "America/Paramaribo")).toMatch(/^27-12-2026, 10:30\sPM$/);
  });
});

describe("the choice", () => {
  it("is the standard until something that exists is chosen", () => {
    expect(formatSettings(null)).toEqual(standardFormat.settings);
    expect(formatSettings({ dateFormat: "toString", numberFormat: "", weekStart: 3 })).toEqual(standardFormat.settings);
    expect(formatSettings({ dateFormat: "yyyy-mm-dd", numberFormat: "space-comma", weekStart: 1 })).toEqual({ dateFormat: "yyyy-mm-dd", numberFormat: "space-comma", weekStart: 1 });
  });

  it("gives the same formatting for the same settings", () => {
    expect(formatFor({ ...standardFormat.settings })).toBe(standardFormat);
  });

  describe("in messages", () => {
    afterEach(() => setCurrentFormat(() => undefined));

    it("is the person's own", () => {
      const lines = [
        { categoryId: "food", amount: "1000" },
        { categoryId: "home", amount: "0,5" },
      ];
      const problem = () =>
        flowSchema.safeParse({ type: "expense", amount: "1234,5", currency: "EUR", date: "2026-12-28", description: "Shop", settled: false, splits: lines }).error?.issues[0].message;
      expect(problem()).toBe("The lines add up to €1,000.50, not €1,234.50");
      setCurrentFormat(() => withNumbers("point-comma"));
      expect(problem()).toBe("The lines add up to €1.000,50, not €1.234,50");
      expect(currentFormat()).toBe(withNumbers("point-comma"));
    });
  });
});
