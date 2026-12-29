import { describe, expect, it } from "vitest";

import { compact, defaultLayout, freeSpot, moveInList, periodOf, toLayout } from "./dashboard";

describe("dashboard layout", () => {
  it("falls back to the default, which has no overlaps", () => {
    expect(toLayout(null)).toEqual(defaultLayout);
    expect(compact(defaultLayout.items)).toHaveLength(defaultLayout.items.length);
  });

  it("carries a two-column layout over, without what was hidden", () => {
    const { items } = toLayout({ left: ["budget", "summary"], right: ["netWorth", "goals"], hidden: ["goals"] });
    expect(items.map((i) => [i.type, i.x, i.y])).toEqual([
      ["budget", 0, 0],
      ["accounts", 6, 0],
      ["figure", 0, 9],
      ["figure", 3, 9],
      ["figure", 0, 13],
      ["figure", 3, 13],
    ]);
  });

  it("keeps what it is given within the grid", () => {
    const { items } = toLayout({
      items: [
        { id: "a", type: "figure", x: 99, y: -4, w: 1, h: 999, settings: { period: "7d", metric: "cash", accounts: [1, "x", "x"] } },
        { id: "a", type: "goals" },
        { id: "b", type: "nope" },
      ],
    });
    expect(items).toEqual([{ id: "a", type: "figure", x: 10, y: 0, w: 2, h: 40, settings: { metric: "cash", accounts: ["x"] } }]);
    expect(periodOf(items[0])).toBe("thisMonth");
  });

  it("places, compacts and reorders", () => {
    const items = [
      { id: "a", x: 0, y: 0, w: 6, h: 2 },
      { id: "b", x: 0, y: 5, w: 6, h: 3 },
    ];
    expect(freeSpot(items, 6, 2)).toEqual({ x: 6, y: 0 });
    expect(compact(items).map((i) => i.y)).toEqual([0, 2]);
    // Reordering for a phone leaves every place on the grid alone.
    expect(moveInList(items, "b", -1)).toEqual([items[1], items[0]]);
  });
});
