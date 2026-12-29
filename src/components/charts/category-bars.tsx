import Link from "next/link";
import { use } from "react";

import { ShareBar } from "@/components/charts/chart-parts";
import { percentOf } from "@/lib/percent";
import { getFormat } from "@/server/format";

/**
 * Ranked horizontal bars, largest first, one hue. A category with more refunded than spent has no
 * bar but stays in the list, so the rows still add up to the total. Every bar carries its name and value, so
 * the list doubles as its own table; the tooltip adds the share of the total.
 */
export function CategoryBars({
  items,
  currency,
  hrefFor,
  barClassName = "bg-chart-1",
  shareOf = "spending",
  limit,
}: {
  items: { id: string; name: string; icon?: string; units: bigint }[];
  currency: string;
  /** Nothing for a row that leads nowhere. */
  hrefFor?: (id: string) => string | undefined;
  /** Fill class, to match the series colour elsewhere on the page. */
  barClassName?: string;
  /** Used in the tooltip: "12% of spending". */
  shareOf?: string;
  /** Show only the largest few. */
  limit?: number;
}) {
  const format = use(getFormat());
  const all = [...items].filter((item) => item.units !== 0n).sort((a, b) => (b.units > a.units ? 1 : -1));
  const sorted = limit ? all.slice(0, limit) : all;
  const max = sorted[0]?.units ?? 0n;
  // Shares are of what was spent, without the refunds that exceed it.
  const total = all.reduce((sum, item) => (item.units > 0n ? sum + item.units : sum), 0n);
  if (sorted.length === 0) return null;

  return (
    <ul className="flex flex-col gap-3">
      {sorted.map((item) => {
        const amount = format.money(item.units, currency);
        const href = hrefFor?.(item.id);
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate">
                {item.icon && (
                  <span aria-hidden="true" className="mr-2">
                    {item.icon}
                  </span>
                )}
                {item.name}
              </span>
              <span className="tabular-nums text-muted-foreground">{amount}</span>
            </span>
            {item.units > 0n ? (
              <ShareBar
                percent={percentOf(item.units, max) ?? 0}
                className={`${barClassName} transition-opacity group-hover:opacity-80`}
              />
            ) : (
              <span className="text-xs text-muted-foreground">More refunded than {shareOf === "income" ? "received" : "spent"}</span>
            )}
          </>
        );
        return (
          <li
            key={item.id}
            title={item.units > 0n ? `${item.name}: ${amount} (${format.percent(percentOf(item.units, total) ?? 0)} of ${shareOf})` : undefined}
          >
            {href ? (
              <Link
                href={href}
                className="group flex flex-col gap-1.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {body}
              </Link>
            ) : (
              <div className="flex flex-col gap-1.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
