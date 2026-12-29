import { describe, expect, it } from "vitest";

import { isIsoDate } from "./dates";
import { pageNumber, parseEntryFilters } from "./entry-filters";
import { standardFormat } from "./format";

describe("what comes from the address bar", () => {
  it("takes real dates only", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    for (const value of ["2026-02-29", "2026-02-31", "2026-13-01", "2026-1-1", "today", undefined]) expect(isIsoDate(value)).toBe(false);
    expect(parseEntryFilters({ from: "2026-02-31", to: "2026-03-01" })).toMatchObject({ from: undefined, to: "2026-03-01" });
  });

  it("takes whole page numbers only", () => {
    expect(pageNumber("3")).toBe(3);
    for (const value of ["0", "-1", "1.5", "1e400", "x", "", undefined, ["2", "3"]]) expect(pageNumber(value)).toBe(1);
  });
});

describe("a date that needs its year", () => {
  it("leaves it out only when it can't mean another one", () => {
    const now = "2026-12-26";
    expect(["2026-03-23", "2025-12-31", "2027-01-01", "2027-12-20"].map((day) => standardFormat.nearDate(day, now))).toEqual(["Mar 23", "Dec 31, 2025", "Jan 1", "Dec 20, 2027"]);
  });
});
