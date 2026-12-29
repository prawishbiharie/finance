import { describe, expect, it } from "vitest";

import { guessColumns, guessDateOrder, parseDate, parseSigned, toImportRows } from "./bank-import";
import { toUnits } from "./money";
import { csvLines, parseCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quoted fields and finds the delimiter", () => {
    expect(parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n')).toEqual([["a", "b"], ["x;1", 'say "hi"']]);
    expect(parseCsv('"one,two",b\n1,2')).toEqual([["one,two", "b"], ["1", "2"]]);
    // The line each row starts on, past a "sep=" line, an empty one and a line break in a field.
    for (const end of ["\n", "\r\n"]) {
      expect(csvLines(["sep=;", "a;b", "", '1;"x', 'y"', "2;z"].join(end)).map((row) => row.line)).toEqual([2, 4, 6]);
    }
  });
});

describe("dates and amounts", () => {
  it("reads the common date shapes", () => {
    expect(parseDate("20261203", "dmy")).toBe("2026-12-03");
    expect(parseDate("3-12-2026", "dmy")).toBe("2026-12-03");
    expect(parseDate("12/03/26", "mdy")).toBe("2026-12-03");
    expect(parseDate("31-02-2026", "dmy")).toBeUndefined();
    expect(guessDateOrder(["01/02/2026", "01/31/2026"])).toBe("mdy");
  });

  it("reads months written out", () => {
    for (const value of ["25 Dec 2025", "25-DEC-2025", "25 december 2025", "Dec 25, 2025", "December 25 2025", "25-Dec-25", "25 Dec 2025 10:33"]) {
      expect(parseDate(value, "mdy")).toBe("2025-12-25");
    }
    expect(parseDate("5 mrt. 2026", "dmy")).toBe("2026-03-05");
    expect(parseDate("31 Feb 2026", "dmy")).toBeUndefined();
    expect(parseDate("5 Foo 2026", "dmy")).toBeUndefined();
  });

  it("keeps the sign", () => {
    expect(parseSigned("-€ 1.234,50", "EUR")).toBe(-12345000n);
    expect(parseSigned("(12.00)", "EUR")).toBe(-120000n);
    expect(parseSigned("12,00-", "EUR")).toBe(-120000n);
    expect(parseSigned("ten", "EUR")).toBeUndefined();
  });
});

describe("toImportRows", () => {
  it("handles a signed column", () => {
    const [header, ...rows] = parseCsv("Date,Description,Amount\n2026-12-01,Shop,-10.50\nsoon,Shop,1\n2026-12-02,Shop,");
    const result = toImportRows(rows, guessColumns(header), "dmy", "EUR");
    expect(result.rows).toEqual([{ date: "2026-12-01", description: "Shop", payee: "", amount: "-10.5000" }]);
    expect(result.skipped).toEqual([{ index: 1, reason: "“soon” is not a date" }, { index: 2, reason: "It has no amount" }]);
  });

  it("handles an in/out column and separate columns", () => {
    const [header, ...rows] = parseCsv('Datum;Naam;Af Bij;Bedrag (EUR)\n20261201;Albert;Af;"12,50"');
    expect(toImportRows(rows, guessColumns(header), "dmy", "EUR").rows[0].amount).toBe("-12.5000");
    const [two, ...more] = parseCsv("Date,Debit,Credit\n2026-12-01,,8.00");
    expect(toImportRows(more, guessColumns(two), "dmy", "EUR").rows[0].amount).toBe("8.0000");
  });

  it("takes 0.00 in the column a row doesn't use", () => {
    const [header, ...rows] = parseCsv("Date,Debit,Credit\n2026-12-01,12.00,0.00\n2026-12-02,0.00,8.00\n2026-12-03,-3.00,0\n2026-12-04,0.00,0.00\n2026-12-05,x,0.00");
    const result = toImportRows(rows, guessColumns(header), "dmy", "EUR");
    expect(result.rows.map((row) => row.amount)).toEqual(["-12.0000", "8.0000", "-3.0000"]);
    expect(result.skipped.map((row) => row.index)).toEqual([3, 4]);
  });
});

describe("parseSigned", () => {
  it("reads .5 in a bank file as a half", () => {
    expect(parseSigned("-.5", "EUR")).toBe(toUnits("-0.5"));
  });

  it("drops the account's own currency and nothing else", () => {
    expect(parseSigned("EUR 500,00", "EUR")).toBe(toUnits("500"));
    expect(parseSigned("Rs.5", "EUR")).toBeUndefined();
    expect(parseSigned("abc12", "EUR")).toBeUndefined();
  });

  it("knows which way money went, in English and Dutch, and never guesses", () => {
    const header = ["Datum", "Omschrijving", "Debet/Credit", "Bedrag"];
    const columns = guessColumns(header);
    expect(columns.direction).toBe(2);
    const { rows, skipped } = toImportRows(
      ["Debet", "Credit", "D", "C", "Af", "Bij", "Afschrijving", "Transfer", ""].map((way) => ["2026-03-05", "x", way, "10,00"]),
      columns,
      "dmy",
      "SRD",
    );
    expect(rows.map((row) => row.amount)).toEqual(["-10.0000", "10.0000", "-10.0000", "10.0000", "-10.0000", "10.0000", "-10.0000"]);
    expect(skipped.map((row) => row.index)).toEqual([7, 8]);
    expect(guessColumns(["Datum", "Omschrijving", "Debet", "Credit"])).toMatchObject({ moneyOut: 2, moneyIn: 3, direction: -1 });
  });

  it("refuses a number with a sign inside it, and a year that is a slip", () => {
    expect(["10-20", "2026-03-05", "-5-", "(12.00)", "12,00-", "- € 1.234,50", "+7"].map((value) => parseSigned(value, "EUR"))).toEqual(
      [undefined, undefined, undefined, -120000n, -120000n, -12345000n, 70000n],
    );
    expect([parseDate("3/5/202", "dmy"), parseDate("31-12-98", "dmy"), parseDate("31-12-26", "dmy")]).toEqual([undefined, "1998-12-31", "2026-12-31"]);
  });
});
