import { describe, expect, it } from "vitest";

import { plainDecimal, rateOn, storedRate } from "./rates";

describe("rateOn", () => {
  const history = [
    { date: "2026-03-01", rate: "0.025" },
    { date: "2026-06-01", rate: "0.020" },
  ];

  it("takes the rate in force that day", () => {
    expect(rateOn(history, "2026-05-31")?.rate).toBe("0.025");
    expect(rateOn(history, "2026-06-01")?.rate).toBe("0.020");
  });

  it("uses the earliest rate before there was one", () => {
    expect(rateOn(history, "2026-01-01")?.rate).toBe("0.025");
    expect(rateOn([], "2026-01-01")).toBeUndefined();
  });
});

describe("storedRate", () => {
  it("turns a rate typed the other way round", () => {
    expect(storedRate("40", true)).toBe("0.02500000000000000000");
    // 1 EUR = 16,350 IDR: ten decimals would be cents off on a large amount.
    expect(storedRate("16350", true)).toBe("0.00006116207951070336");
    expect(storedRate("0.5", true)).toBe("2.00000000000000000000");
    expect(storedRate("0,025", false)).toBe("0.025");
  });
});

describe("plainDecimal", () => {
  it("writes a number out with its own digits", () => {
    expect([37.34, 6.1162e-5, 1e-7, 1.5e21, 40, 0.1].map(plainDecimal)).toEqual(["37.34", "0.000061162", "0.0000001", "1500000000000000000000", "40", "0.1"]);
  });
});

describe("manual rates", () => {
  const history = [
    { date: "2026-01-01", rate: "1", source: "auto" as const },
    { date: "2026-01-02", rate: "2", source: "manual" as const, endDate: "2026-01-04" },
    { date: "2026-01-03", rate: "3", source: "auto" as const },
    { date: "2026-01-05", rate: "5", source: "auto" as const },
  ];
  it("stays in force over fetched rates until ended", () => {
    expect(rateOn(history, "2026-01-03")?.rate).toBe("2");
    expect(rateOn(history, "2026-01-04")?.rate).toBe("3");
    expect(rateOn(history, "2026-01-05")?.rate).toBe("5");
  });
});
