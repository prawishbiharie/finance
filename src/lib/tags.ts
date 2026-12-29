/**
 * Tag colours. A tag stores the key; the dot's class comes from here, so every class name is
 * spelled out for Tailwind. The colour only marks the tag: its name is always written beside it.
 * A fixed set rather than a free choice: these all show in both themes and differ from each other.
 */
export const tagColors = {
  red: { label: "Red", dot: "bg-red-500" },
  orange: { label: "Orange", dot: "bg-orange-500" },
  amber: { label: "Amber", dot: "bg-amber-400" },
  lime: { label: "Lime", dot: "bg-lime-500" },
  green: { label: "Green", dot: "bg-green-600" },
  teal: { label: "Teal", dot: "bg-teal-500" },
  sky: { label: "Sky blue", dot: "bg-sky-400" },
  blue: { label: "Blue", dot: "bg-blue-500" },
  violet: { label: "Violet", dot: "bg-violet-500" },
  magenta: { label: "Magenta", dot: "bg-fuchsia-500" },
  pink: { label: "Pink", dot: "bg-pink-500" },
  rose: { label: "Rose", dot: "bg-rose-300" },
  lavender: { label: "Lavender", dot: "bg-purple-300" },
  burgundy: { label: "Burgundy", dot: "bg-rose-800 dark:bg-rose-700" },
  brown: { label: "Brown", dot: "bg-yellow-700" },
  forest: { label: "Dark green", dot: "bg-green-800 dark:bg-emerald-700" },
  navy: { label: "Navy", dot: "bg-blue-800 dark:bg-blue-700" },
  gray: { label: "Gray", dot: "bg-stone-400" },
} as const;

export type TagColor = keyof typeof tagColors;

export const tagColorKeys = Object.keys(tagColors) as [TagColor, ...TagColor[]];

/** The dot class for a stored colour (unknown values fall back to gray). */
export function tagDot(color: string) {
  return (tagColors[color as TagColor] ?? tagColors.gray).dot;
}

/** A tag as pages pass it to client components. */
export type TagOption = { id: string; name: string; color: string };
