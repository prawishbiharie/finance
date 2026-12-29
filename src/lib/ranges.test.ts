import { describe, expect, it } from "vitest";

import { standardFormat } from "@/lib/format";
import { dayTicks, movementPeriod, parseRange, rangeNote, rangeStart, sampleDays } from "@/lib/ranges";

describe("chart days", () => {
  it("run from the start to today, whatever the length", () => {
    for (const start of ["2025-06-19", "2025-03-01", "2024-06-20", "2021-01-31"]) {
      const days = sampleDays(start, "2025-06-20");
      expect([days[0], days.at(-1)]).toEqual([start, "2025-06-20"]);
      expect(days).toEqual([...new Set(days)].sort());
      const ticks = dayTicks(days, standardFormat);
      expect([ticks[0].index, ticks.at(-1)!.index]).toEqual([0, days.length - 1]);
      expect(new Set(ticks.map((tick) => tick.index)).size).toBe(ticks.length);
    }
  });

  it("only take a range that exists from the address", () => {
    expect(["1y", "toString", "constructor", "", undefined, ["1y"]].map((value) => parseRange(value))).toEqual(["1y", "3m", "3m", "3m", "3m", "3m"]);
  });

  it("say over which time something changed", () => {
    expect((["1m", "1y", "ytd", "all"] as const).map(rangeNote)).toEqual(["in 1 month", "in 1 year", "this year", "since you started"]);
  });

  it("start a month before the end of a longer one", () => {
    expect(rangeStart("1m", "2025-03-31", undefined)).toBe("2025-02-28");
    expect(rangeStart("all", "2025-06-20", "2023-02-01")).toBe("2023-02-01");
  });

  it("count money in and out from the day after the start, or from an account's own first day", () => {
    expect(movementPeriod("2025-05-31", "2023-02-01")).toEqual({ from: "2025-06-01", whole: false });
    expect(movementPeriod("2025-06-19", "2025-06-19")).toEqual({ from: "2025-06-19", whole: true });
  });
});
