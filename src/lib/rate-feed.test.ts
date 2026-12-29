import { describe, expect, it } from "vitest";

import { feedRates, feedUrl, missingFrom } from "./rate-feed";

describe("missingFrom", () => {
  it("asks for everything when nothing, or only later days, is stored", () => {
    expect(missingFrom(undefined, "2026-01-01", "2026-03-01")).toBe("2026-01-01");
    expect(missingFrom({ first: "2026-02-01", last: "2026-03-01" }, "2026-01-01", "2026-03-01")).toBe("2026-01-01");
  });
  it("asks from the day after the last one, and not at all when up to date", () => {
    expect(missingFrom({ first: "2026-01-01", last: "2026-02-28" }, "2026-01-01", "2026-03-01")).toBe("2026-03-01");
    expect(missingFrom({ first: "2026-01-01", last: "2026-03-01" }, "2026-01-01", "2026-03-01")).toBeUndefined();
  });
});

describe("feed", () => {
  it("sends only currencies and dates", () => {
    expect(feedUrl("USD", "SRD", "2026-01-01", "2026-01-02")).toBe(
      "https://api.frankfurter.dev/v2/rates?base=USD&quotes=SRD&from=2026-01-01&to=2026-01-02",
    );
  });
  it("keeps the published figure and skips what it can't read", () => {
    expect(feedRates([{ date: "2026-01-01", base: "USD", quote: "SRD", rate: 37.34 }, { base: "GBP", rate: 0 }, null])).toEqual([
      { date: "2026-01-01", currency: "USD", rate: "37.34" },
    ]);
    expect(feedRates({ message: "not found" })).toEqual([]);
  });
});
