import { describe, expect, it } from "vitest";

import { niceScale } from "./chart-scale";
import { standardFormat } from "./format";

const labels = (values: number[], zeroBased = false) => {
  const { ticks } = niceScale(values, { zeroBased });
  return { ticks, texts: ticks.map((tick) => standardFormat.axis("EUR", ticks)(tick)) };
};

describe("axis labels", () => {
  it("are as short as they can be", () => {
    expect(labels([0, 9000], true).texts).toEqual(["€0", "€2.5K", "€5K", "€7.5K", "€10K"]);
  });

  it("say exactly where each gridline is, so no two read the same", () => {
    for (const values of [[2310289.79, 2318253.43], [-1250.55, 0], [990000000000000, 999999999999999], [0.01, 0.04], [0, 0], [1234.5], [-2e6, 3e6]]) {
      const { ticks, texts } = labels(values);
      expect(new Set(texts).size, texts.join(" ")).toBe(ticks.length);
    }
    expect(labels([2310000, 2320000]).texts).toEqual(["€2.31M", "€2.3125M", "€2.315M", "€2.3175M", "€2.32M"]);
  });
});
