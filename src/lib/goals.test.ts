import { describe, expect, it } from "vitest";

import { goalPace, goalPercent, goalTotals, paceMonths } from "./goals";

const goal = (accountId: string | null, saved: bigint, target: bigint) => ({ accountId, currency: "EUR", saved, target });

describe("goalTotals", () => {
  it("caps each goal at its target", () => {
    expect(goalTotals([goal(null, 300n, 100n), goal(null, 40n, 100n)]).saved.get("EUR")).toBe(140n);
  });

  it("counts an account's money once", () => {
    expect(goalTotals([goal("a", 145n, 100n), goal("a", 145n, 200n)]).saved.get("EUR")).toBe(145n);
    expect(goalTotals([goal("a", 500n, 100n), goal("a", 500n, 200n)]).saved.get("EUR")).toBe(300n);
  });

  it("never counts an overdrawn account as negative savings", () => {
    expect(goalTotals([goal("a", -50n, 100n)]).saved.get("EUR")).toBe(0n);
  });
});

describe("goalPercent", () => {
  it("shows 100% only once the target is there, and nothing below zero", () => {
    expect([-50n, 0n, 9_999n, 10_000n, 20_000n].map((saved) => goalPercent({ saved, target: 10_000n }))).toEqual([0, 0, 99, 100, 100]);
  });
});

describe("paceMonths", () => {
  it("counts full months of history, up to six", () => {
    const today = "2026-12-26";
    expect([undefined, "2026-12-26", "2026-11-27", "2026-11-26", "2026-09-30", "2026-06-26", "2020-01-01"].map((first) => paceMonths(first, today))).toEqual([0, 0, 0, 1, 2, 6, 6]);
    // A month back from the 31st is the last day of the shorter one.
    expect(paceMonths("2027-02-28", "2027-03-31")).toBe(1);
  });
});

describe("goalPace", () => {
  const today = "2026-12-26";
  it("runs the average month on to the target", () => {
    expect(goalPace({ grown: 600n, months: 6, left: 300n, today })).toEqual({ perMonth: 100n, reach: "2027-03-26" });
    expect(goalPace({ grown: 600n, months: 6, left: 350n, today })).toEqual({ perMonth: 100n, reach: "2027-04-10" });
    expect(goalPace({ grown: 100n, months: 1, left: 1n, today })).toEqual({ perMonth: 100n, reach: today });
  });

  it("gives no date without growth or history, or for one too far away", () => {
    expect(goalPace({ grown: 0n, months: 6, left: 300n, today })).toBeNull();
    expect(goalPace({ grown: -5n, months: 6, left: 300n, today })).toBeNull();
    expect(goalPace({ grown: 5n, months: 0, left: 300n, today })).toBeNull();
    expect(goalPace({ grown: 6n, months: 6, left: 600n, today })?.reach).toBe("2076-12-26");
    expect(goalPace({ grown: 6n, months: 6, left: 601n, today })).toEqual({ perMonth: 1n, reach: null });
  });
});
