import Link from "next/link";
import { use } from "react";

import { Fit } from "@/components/fit";
import { otherColor, type SliceColor } from "@/components/charts/categorical";
import { percentOf } from "@/lib/percent";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";

export type DonutItem = {
  key: string;
  label: string;
  icon?: string;
  units: bigint;
  formatted: string;
  href?: string;
  color: SliceColor;
};

/** How many slices are named before the rest share one. */
const SLICES = 8;

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Shares of a total as a ring with the total in the middle, and a legend that names every
 * slice with its amount and share. Items come largest first; past eight the rest
 * fold into "Everything else" (`otherUnits` formatted by the caller).
 */
export function DonutChart({
  items,
  total,
  formatAmount,
  label,
}: {
  items: DonutItem[];
  total: string;
  formatAmount: (units: bigint) => string;
  label: string;
}) {
  const format = use(getFormat());
  const positive = items.filter((item) => item.units > 0n);
  const sum = positive.reduce((all, item) => all + item.units, 0n);
  if (sum <= 0n) return null;
  const head = positive.length > SLICES ? positive.slice(0, SLICES - 1) : positive;
  const rest = positive.slice(head.length);
  const restUnits = rest.reduce((all, item) => all + item.units, 0n);
  const slices = [
    ...head,
    ...(rest.length
      ? [{ key: "other", label: `Everything else (${rest.length})`, units: restUnits, formatted: formatAmount(restUnits), color: otherColor, icon: undefined, href: undefined }]
      : []),
  ].map((slice) => ({ ...slice, percent: percentOf(slice.units, sum) ?? 0 }));

  // Where each slice starts, as a length along the ring.
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((all, s) => all + (s.percent / 100) * CIRCUMFERENCE, 0));

  return (
    <div className="flex flex-col items-center gap-6 md:flex-row md:items-center md:gap-10">
      <div className="relative size-52 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={label}>
          {slices.map((slice, i) => {
            const length = (slice.percent / 100) * CIRCUMFERENCE;
            const gap = slices.length > 1 ? 0.8 : 0;
            return (
              <circle
                key={slice.key}
                cx="50"
                cy="50"
                r={RADIUS}
                fill="none"
                strokeWidth="11"
                strokeDasharray={`${Math.max(0.4, length - gap)} ${CIRCUMFERENCE}`}
                strokeDashoffset={-starts[i]}
                className={slice.color.stroke}
              >
                <title>{`${slice.label}: ${slice.formatted} (${format.percent(slice.percent)})`}</title>
              </circle>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <Fit className="w-3/4 text-center text-lg font-semibold tabular-nums">{total}</Fit>
          <span className="text-xs text-muted-foreground">Total</span>
        </div>
      </div>
      <ul className="grid w-full min-w-0 flex-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
        {slices.map((slice) => (
          <li key={slice.key} className="flex min-w-0 items-start gap-2 text-sm">
            <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", slice.color.fill)} aria-hidden="true" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">
                {slice.icon && <span aria-hidden="true">{slice.icon} </span>}
                {slice.href ? (
                  <Link href={slice.href} className="hover:underline">
                    {slice.label}
                  </Link>
                ) : (
                  slice.label
                )}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {slice.formatted} ({format.percent(slice.percent)})
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
