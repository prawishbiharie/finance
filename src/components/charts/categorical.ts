/*
 * Chart colours of categories (--cat-* and --income-* in globals.css). A category keeps its saved
 * slot, so it looks the same in every period; income is shades of the income green. Full class
 * names so Tailwind picks them up. Colour never stands alone: every mark has a named legend row.
 */
export type SliceColor = { fill: string; stroke: string };

const expenseColors: SliceColor[] = [
  { fill: "bg-cat-1", stroke: "stroke-cat-1" },
  { fill: "bg-cat-2", stroke: "stroke-cat-2" },
  { fill: "bg-cat-3", stroke: "stroke-cat-3" },
  { fill: "bg-cat-4", stroke: "stroke-cat-4" },
  { fill: "bg-cat-5", stroke: "stroke-cat-5" },
  { fill: "bg-cat-6", stroke: "stroke-cat-6" },
  { fill: "bg-cat-7", stroke: "stroke-cat-7" },
  { fill: "bg-cat-8", stroke: "stroke-cat-8" },
  { fill: "bg-cat-9", stroke: "stroke-cat-9" },
  { fill: "bg-cat-10", stroke: "stroke-cat-10" },
  { fill: "bg-cat-11", stroke: "stroke-cat-11" },
  { fill: "bg-cat-12", stroke: "stroke-cat-12" },
];

const incomeColors: SliceColor[] = [
  { fill: "bg-income-1", stroke: "stroke-income-1" },
  { fill: "bg-income-2", stroke: "stroke-income-2" },
  { fill: "bg-income-3", stroke: "stroke-income-3" },
  { fill: "bg-income-4", stroke: "stroke-income-4" },
  { fill: "bg-income-5", stroke: "stroke-income-5" },
];

/** For account groups, which have fixed slots. */
export const categoricalColors = expenseColors;

/** For "everything else". */
export const otherColor: SliceColor = { fill: "bg-cat-other", stroke: "stroke-cat-other" };

/** The colour in `slot` (1-based, as saved on a category), or the "other" grey without one. */
export function categoryColor(type: "expense" | "income", slot: number | null | undefined): SliceColor {
  return (type === "income" ? incomeColors : expenseColors)[(slot ?? 0) - 1] ?? otherColor;
}
