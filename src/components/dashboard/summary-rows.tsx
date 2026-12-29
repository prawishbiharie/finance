import Link from "next/link";

import { Fit } from "@/components/fit";
import { cn } from "@/lib/utils";

/*
 * The dashboard's summary cards (spending, budget, goals) read as one set: a headline figure,
 * then rows of the same height with an icon, a name, an amount and a slim bar.
 */

export function SummaryFigure({ value, note, alert }: { value: React.ReactNode; note: React.ReactNode; alert?: boolean }) {
  return (
    <p className="flex flex-col gap-0.5">
      <Fit className="text-2xl font-semibold tracking-tight tabular-nums">{value}</Fit>
      <span className={cn("text-xs", alert ? "text-destructive" : "text-muted-foreground")}>{note}</span>
    </p>
  );
}

export function SummaryList({ children }: { children: React.ReactNode }) {
  return <ul className="flex flex-col divide-y divide-border border-t border-border">{children}</ul>;
}

export function SummaryItem({
  icon,
  name,
  amount,
  detail,
  bar,
  href,
}: {
  icon: React.ReactNode;
  name: string;
  amount: string;
  /** The line under the bar: what the amount is measured against. */
  detail: string;
  /** Nothing when there is no share or progress to draw. */
  bar?: React.ReactNode;
  href: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">{name}</span>
            <span className="shrink-0 tabular-nums">{amount}</span>
          </span>
          {bar}
          <span className="truncate text-xs text-muted-foreground tabular-nums">{detail}</span>
        </span>
      </Link>
    </li>
  );
}

/** A category's share of all spending, drawn like the meters beside it. */
export function ShareMeter({ percent }: { percent: number }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className="block h-full rounded-full bg-chart-1" style={{ width: `${Math.max(1, Math.min(100, percent))}%` }} />
    </span>
  );
}
