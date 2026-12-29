import { describe, expect, it } from "vitest";

import { forecast, safeToSpend } from "./forecast";

const today = "2026-12-25";

describe("forecast", () => {
  it("runs the balance forward and finds where an account runs short", () => {
    const result = forecast({
      today,
      length: 3,
      start: 1000n,
      accounts: new Map([["bank", 500n]]),
      perDay: 10n,
      events: [
        { date: "2026-12-20", units: -100n, name: "Overdue bill" },
        { date: "2026-12-27", units: -700n, name: "Rent", accountId: "bank" },
        { date: "2026-12-28", units: 900n, name: "Salary", accountId: "bank" },
      ],
    });
    expect(result.balances).toEqual([900n, 890n, 180n, 1070n]);
    expect(result.lowest).toEqual({ date: "2026-12-27", units: 180n });
    expect(result.shortfalls).toEqual([{ accountId: "bank", date: "2026-12-27", units: -200n }]);
  });

  it("counts a salary before the rent of the same day", () => {
    const { shortfalls } = forecast({
      today,
      length: 0,
      start: 0n,
      accounts: new Map([["a", 0n]]),
      events: [
        { date: today, units: -50n, name: "Rent", accountId: "a" },
        { date: today, units: 50n, name: "Salary", accountId: "a" },
      ],
    });
    expect(shortfalls).toEqual([]);
  });
});

describe("safe to spend", () => {
  it("takes off what is due before the next income, goals and cards", () => {
    const events = [
      { date: "2026-12-29", units: -300n, name: "Bill" },
      { date: "2026-12-31", units: -999n, name: "Due on payday" },
      { date: "2026-12-31", units: 5000n, name: "Salary" },
    ];
    expect(safeToSpend({ today, until: "2026-12-31", cash: 1000n, events, goals: 100n, cards: 40n })).toEqual({
      safe: 560n,
      due: 300n,
      days: 6,
      perDay: 93n,
    });
  });
});
