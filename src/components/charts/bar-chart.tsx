"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";

import {
  AXIS_OFFSET,
  ChartAxis,
  ChartGridlines,
  ChartLegend,
  ChartTable,
  ChartTooltip,
  type SeriesMark,
} from "@/components/charts/chart-parts";
import { useFormat } from "@/components/format";
import { niceScale } from "@/lib/chart-scale";
import { cn } from "@/lib/utils";

export type ChartSeries = {
  label: string;
  /** Fill class from the chart tokens, e.g. "bg-chart-1". */
  className: string;
};

export type ChartDatum = {
  key: string;
  /** Short axis label ("Dec"). */
  label: string;
  /** Tooltip and table heading ("December 2026"). */
  title: string;
  /** One value per series, in major units (only used for bar heights). */
  values: number[];
  /** The same values formatted for reading. */
  formatted: string[];
  /** An extra tooltip line, e.g. the net amount. */
  note?: string;
  href?: string;
  selected?: boolean;
};

/**
 * Vertical bars per period, one or two series side by side. Hover or focus a period for its
 * values; every period links when `href` is set. A table view sits under the chart.
 */
export function BarChart({
  data,
  series,
  currency,
  label,
  height = 208,
  tableHeading = "Period",
}: {
  data: ChartDatum[];
  series: ChartSeries[];
  currency: string;
  label: string;
  height?: number;
  tableHeading?: string;
}) {
  const format = useFormat();
  const [active, setActive] = useState<number | null>(null);
  const tooltipId = useId();

  // Bars grow from zero; anything below it is drawn as nothing.
  const scale = useMemo(() => niceScale(data.flatMap((d) => d.values.map((v) => Math.max(0, v))), { zeroBased: true }), [data]);
  const axis = format.axis(currency, scale.ticks);
  const marks: SeriesMark[] = series.map((s) => ({ kind: "bar", className: s.className }));

  const current = active === null ? undefined : data[active];
  const position = active === null ? 0 : ((active + 0.5) / data.length) * 100;

  return (
    <figure aria-label={label} className="@container flex flex-col gap-3">
      {series.length > 1 && <ChartLegend items={series.map((s, i) => ({ label: s.label, mark: marks[i] }))} />}

      <div className="flex" style={{ height }}>
        <ChartAxis scale={scale} format={axis} />
        <div className="relative flex-1">
          <ChartGridlines scale={scale} />
          <div className="absolute inset-0 flex" onMouseLeave={() => setActive(null)}>
            {data.map((d, index) => {
              const bars = d.values.map((value, i) => (
                <span
                  key={series[i].label}
                  className={cn(
                    "w-full max-w-4 rounded-t-[4px] transition-opacity",
                    series[i].className,
                    active !== null && active !== index && "opacity-60",
                  )}
                  style={{ height: `${scale.at(Math.max(0, value)) * 100}%` }}
                />
              ));
              const props = {
                className: cn(
                  "relative flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 rounded-sm px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  d.selected && "bg-nav-hover",
                ),
                "aria-label": `${d.title}: ${series.map((s, i) => `${s.label} ${d.formatted[i]}`).join(", ")}`,
                "aria-describedby": active === index ? tooltipId : undefined,
                onMouseEnter: () => setActive(index),
                onFocus: () => setActive(index),
                onBlur: () => setActive(null),
              };
              return d.href ? (
                <Link key={d.key} href={d.href} aria-current={d.selected ? "true" : undefined} {...props}>
                  {bars}
                </Link>
              ) : (
                <div key={d.key} tabIndex={0} role="img" {...props}>
                  {bars}
                </div>
              );
            })}
          </div>

          {current && (
            <ChartTooltip
              id={tooltipId}
              position={position}
              title={current.title}
              rows={series.map((s, i) => ({ label: s.label, value: current.formatted[i], mark: marks[i] }))}
              note={current.note}
            />
          )}
        </div>
      </div>

      <div className={cn("flex", AXIS_OFFSET)} aria-hidden="true">
        {data.map((d) => (
          <span
            key={d.key}
            className={cn("flex-1 truncate text-center text-[11px] text-muted-foreground", d.selected && "font-medium text-foreground")}
          >
            {/* A year of months on a phone has room for an initial each, not three letters. */}
            {data.length > 8 ? (
              <>
                <span className="@sm:hidden">{d.label.slice(0, 1)}</span>
                <span className="hidden @sm:inline">{d.label}</span>
              </>
            ) : (
              d.label
            )}
          </span>
        ))}
      </div>

      <ChartTable
        heading={tableHeading}
        columns={series.map((s) => s.label)}
        rows={data.map((d) => ({ key: d.key, title: d.title, values: d.formatted }))}
      />
    </figure>
  );
}
