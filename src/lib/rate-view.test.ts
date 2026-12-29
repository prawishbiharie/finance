import { describe, expect, it } from "vitest";

import { compareExchange, yearRange } from "./rate-view";
import type { DatedRate } from "./rates";

const rate = (date: string, value: string, source = "auto") => ({ date, rate: value, source }) as DatedRate;
const histories = new Map([["USD", [rate("2026-01-01", "36"), rate("2026-06-01", "38")]]]);
const usd = (units: bigint) => ({ units, currency: "USD", account: "Dollars" });
const srd = (units: bigint) => ({ units, currency: "SRD", account: "Bank" });

describe("exchanges against the published rate", () => {
  it("shows what buying dollars cost over it", () => {
    const result = compareExchange({ id: "1", date: "2026-06-02", from: srd(3900_0000n), to: usd(100_0000n) }, "SRD", histories);
    expect(result).toMatchObject({ quoted: "USD", in: "SRD", rate: 39, published: 38, difference: -100_0000n });
  });

  it("shows what selling dollars gained over it", () => {
    const result = compareExchange({ id: "2", date: "2026-03-01", from: usd(100_0000n), to: srd(3700_0000n) }, "SRD", histories);
    expect(result).toMatchObject({ rate: 37, published: 36, difference: 100_0000n });
  });

  it("makes no comparison for a day before the published rates", () => {
    const result = compareExchange({ id: "3", date: "2025-01-01", from: srd(10n), to: usd(1n) }, "SRD", histories);
    expect(result.published).toBeUndefined();
  });
});

describe("year range", () => {
  it("averages by day, not by the number of changes", () => {
    const result = yearRange([rate("2026-01-01", "36"), rate("2026-01-03", "39")], "2026-01-03");
    expect(result).toEqual({ high: 39, low: 36, average: 37 });
  });
});
