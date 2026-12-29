import { describe, expect, it } from "vitest";

import { toUnits } from "./money";
import { coveredByBalance, includedByDefault, openingFor } from "./opening";

const line = (date: string, amount: string) => ({ date, amount: toUnits(amount) });

describe("openingFor", () => {
  it("is the stated balance until something older is recorded", () => {
    expect(openingFor(toUnits("100"), "2026-10-14", [])).toEqual({ amount: toUnits("100"), date: "2026-10-14" });
  });

  it("keeps the stated balance by opening with what is left, before the oldest line", () => {
    const covered = [line("2026-09-08", "-1"), line("2026-10-14", "20")];
    expect(openingFor(toUnits("100"), "2026-10-14", covered)).toEqual({ amount: toUnits("81"), date: "2026-09-07" });
  });

  it("can leave nothing to open with", () => {
    expect(openingFor(toUnits("5"), "2026-01-10", [line("2026-01-01", "5")]).amount).toBe(0n);
  });
});

describe("coveredByBalance", () => {
  const accounts = [{ id: "a", balanceDate: "2026-10-14" }, { id: "b", balanceDate: null }, undefined];

  it("finds the accounts whose balance already includes that day", () => {
    expect(coveredByBalance(accounts, "2026-10-14").map((a) => a.id)).toEqual(["a"]);
    expect(coveredByBalance(accounts, "2026-10-15")).toEqual([]);
    expect(coveredByBalance(accounts, undefined)).toEqual([]);
  });
});

describe("includedByDefault", () => {
  const accounts = [{ id: "a", balanceDate: "2026-10-14" }, { id: "b", balanceDate: "2026-10-20" }, undefined];

  it("counts earlier days as part of the balance, but not the day itself", () => {
    expect(includedByDefault(accounts.slice(0, 1), "2026-10-13")).toBe(true);
    expect(includedByDefault(accounts.slice(0, 1), "2026-10-14")).toBe(false);
    expect(includedByDefault(accounts, "2026-10-14")).toBe(true);
    expect(includedByDefault(accounts, "2026-10-21")).toBe(false);
  });
});
