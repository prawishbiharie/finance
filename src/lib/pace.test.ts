import { describe, expect, it } from "vitest";

import { monthPassed, spendingTone } from "@/lib/pace";

describe("monthPassed", () => {
  it("counts today in the current month, all of a past one and none of one ahead", () => {
    expect(monthPassed("2026-12-01", "2026-12-25")).toEqual({ day: 25, days: 31 });
    expect(monthPassed("2026-11-01", "2026-12-25")).toEqual({ day: 30, days: 30 });
    expect(monthPassed("2027-01-01", "2026-12-25")).toEqual({ day: 0, days: 31 });
  });
});

describe("spendingTone", () => {
  const half = { day: 15, days: 30 };

  it("is red only past the budget", () => {
    expect(spendingTone(101n, 100n, half)).toBe("over");
    expect(spendingTone(100n, 100n, half)).toBe("good");
  });

  it("is amber when the pace would end past the budget", () => {
    expect(spendingTone(60n, 100n, half)).toBe("near");
    expect(spendingTone(50n, 100n, half)).toBe("good");
    expect(spendingTone(90n, 100n, { day: 29, days: 30 })).toBe("good");
  });

  it("waits until half is spent", () => {
    expect(spendingTone(40n, 100n, { day: 2, days: 30 })).toBe("good");
  });

  it("is never amber for a month that is over or not begun, or without a budget", () => {
    expect(spendingTone(99n, 100n, { day: 30, days: 30 })).toBe("good");
    expect(spendingTone(99n, 100n, { day: 0, days: 30 })).toBe("good");
    expect(spendingTone(99n, null, half)).toBe("good");
  });
});
