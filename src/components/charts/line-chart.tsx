"use client";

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

/**
 * One line. "primary" is the subject (chart-1, 2px, a soft area under it); "reference" is what
 * it is compared with (muted and dashed, so it reads apart without relying on colour).
 */
export type LineSeries = {
  label: string;
  /** Major units per point; null where there is no value (days still to come). */
  values: (number | null)[];
  /** The same values formatted for reading. */
  formatted: (string | null)[];
  tone: "primary" | "reference";
};

const W = 1000;
const H = 1000;

const marks: Record<LineSeries["tone"], SeriesMark> = {
  primary: { kind: "line", className: "stroke-chart-1" },
  reference: { kind: "dashed", className: "stroke-muted-foreground/70" },
};

function path(values: (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let d = "";
  let open = false;
  values.forEach((value, i) => {
    if (value === null) {
      open = false;
      return;
    }
    d += `${open ? "L" : "M"}${x(i).toFixed(1)},${y(value).toFixed(1)}`;
    open = true;
  });
  return d;
}

/**
 * A line chart over evenly spaced points (days, weeks or months). Hover, or focus it and use the
 * arrow keys, for a crosshair with every series' value; a table view sits under it. Two or more
 * series get a legend and a label at the end of each line.
 */
export function LineChart({
  titles,
  ticks,
  series,
  currency,
  label,
  zeroBased = false,
  height = 224,
  tableHeading = "Date",
  precise = false,
}: {
  /** Tooltip and table heading per point ("Dec 22, 2026"). */
  titles: string[];
  /** The x-axis labels to show, by point index. */
  ticks: { index: number; label: string }[];
  series: LineSeries[];
  currency: string;
  label: string;
  /** Start the scale at zero (sums that grow from nothing); otherwise it fits the data. */
  zeroBased?: boolean;
  height?: number;
  tableHeading?: string;
  /** Axis labels with four significant digits, for small figures such as exchange rates. */
  precise?: boolean;
}) {
  const format = useFormat();
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const count = titles.length;

  const scale = useMemo(
    () => niceScale(series.flatMap((s) => s.values).filter((v): v is number => v !== null), { zeroBased }),
    [series, zeroBased],
  );
  const axis = format.axis(currency, scale.ticks, precise);

  const x = (i: number) => (count <= 1 ? W / 2 : (i / (count - 1)) * W);
  const y = (v: number) => (1 - scale.at(v)) * H;
  const pct = (i: number) => (x(i) / W) * 100;
  const multi = series.length > 1;

  // Where each line ends, for its direct label: after the end, or at the right edge on the side the
  // line doesn't come from. Labels at nearly the same height would overlap, so the higher line's
  // label goes above its end and the lower one's below.
  const endLabels = series
    .map((s) => {
      const last = s.values.findLastIndex((v) => v !== null);
      if (last < 0) return null;
      const falls = s.values.slice(Math.max(0, last - Math.ceil(count / 10)), last).some((v) => v !== null && v > s.values[last]!);
      const place: "middle" | "above" | "below" = pct(last) <= 85 ? "middle" : falls ? "below" : "above";
      return { label: s.label, tone: s.tone, left: pct(last), top: (y(s.values[last]!) / H) * 100, place };
    })
    .filter((end) => end !== null)
    .sort((a, b) => a.top - b.top);
  endLabels.forEach((end, i) => {
    const below = endLabels[i + 1];
    if (below && below.top - end.top < 12) {
      end.place = "above";
      below.place = "below";
    }
  });

  function indexAt(clientX: number, target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * (count - 1));
  }

  // Keyboard focus starts at the latest point with a value (not days still to come).
  const latest = Math.max(0, ...series.map((s) => s.values.findLastIndex((v) => v !== null)));

  function onKeyDown(event: React.KeyboardEvent) {
    const current = active ?? latest;
    const next =
      event.key === "ArrowLeft" ? current - 1
      : event.key === "ArrowRight" ? current + 1
      : event.key === "Home" ? 0
      : event.key === "End" ? count - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    setActive(Math.min(count - 1, Math.max(0, next)));
  }

  const readout = (i: number) =>
    `${titles[i]}: ${series.map((s) => `${s.label} ${s.formatted[i] ?? "no value"}`).join(", ")}`;
  const position = active === null ? 0 : pct(active);

  return (
    <figure aria-label={label} className="flex flex-col gap-3">
      {multi && <ChartLegend items={series.map((s) => ({ label: s.label, mark: marks[s.tone] }))} />}

      <div className="flex" style={{ height }}>
        <ChartAxis scale={scale} format={axis} />
        <div className="relative flex-1">
          <ChartGridlines scale={scale} />

          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" className="[stop-color:var(--chart-1)]" stopOpacity="0.1" />
                <stop offset="100%" className="[stop-color:var(--chart-1)]" stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* Reference lines first, so the subject draws on top. */}
            {[...series]
              .sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "reference" ? -1 : 1))
              .map((s) => {
                const line = path(s.values, x, y);
                if (!line) return null;
                if (s.tone === "reference") {
                  return (
                    <path
                      key={s.label}
                      d={line}
                      fill="none"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      className="stroke-muted-foreground/60"
                    />
                  );
                }
                const indexes = s.values.flatMap((v, i) => (v === null ? [] : [i]));
                const area = `${line}L${x(indexes.at(-1)!).toFixed(1)},${H}L${x(indexes[0]).toFixed(1)},${H}Z`;
                return (
                  <g key={s.label}>
                    <path d={area} fill={`url(#${id}-fill)`} />
                    <path
                      d={line}
                      fill="none"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      className="stroke-chart-1"
                    />
                  </g>
                );
              })}
          </svg>

          {/* Direct labels at the end of each line (with a legend, for two or more lines). */}
          {multi &&
            endLabels.map((end) => (
              <span
                key={end.label}
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute whitespace-nowrap text-[11px] font-medium",
                  end.tone === "primary" ? "text-foreground" : "text-muted-foreground",
                  // On a phone a label at the edge covers too much of its line; the legend names it.
                  end.left > 85 && "max-sm:hidden",
                )}
                style={{
                  left: `${end.left}%`,
                  top: `${end.top}%`,
                  transform: `translate(${end.left > 85 ? "-100%" : "6px"}, ${end.place === "above" ? "-140%" : end.place === "below" ? "40%" : "-50%"})`,
                }}
              >
                {end.label}
              </span>
            ))}

          {active !== null && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-l border-foreground/25"
                style={{ left: `${position}%` }}
              />
              {series.map((s) => {
                const value = s.values[active];
                if (value === null) return null;
                return (
                  <span
                    key={s.label}
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background",
                      s.tone === "primary" ? "bg-chart-1" : "bg-muted-foreground",
                    )}
                    style={{ left: `${position}%`, top: `${(y(value) / H) * 100}%` }}
                  />
                );
              })}
              {/* The live region below reads the same values out, so this one stays presentational. */}
              <ChartTooltip
                position={position}
                title={titles[active]}
                rows={series.map((s) => ({ label: s.label, value: s.formatted[active] ?? "–", mark: marks[s.tone] }))}
              />
            </>
          )}

          {/* The hit area: wider than the line, so hovering anywhere over the plot works. */}
          <div
            tabIndex={0}
            role="group"
            aria-label={`${label}. Use the arrow keys to step through the points.`}
            aria-describedby={`${id}-readout`}
            className="absolute inset-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            onPointerMove={(event) => setActive(indexAt(event.clientX, event.currentTarget))}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive((current) => current ?? latest)}
            onBlur={() => setActive(null)}
            onKeyDown={onKeyDown}
          />
          <p id={`${id}-readout`} aria-live="polite" className="sr-only">
            {active !== null ? readout(active) : ""}
          </p>
        </div>
      </div>

      <div className={cn("relative h-4", AXIS_OFFSET)} aria-hidden="true">
        {ticks.map((tick, i) => {
          const left = pct(tick.index);
          // Narrow screens keep the first, middle and last labels so they never run together.
          const keep = i === 0 || i === ticks.length - 1 || i === Math.floor((ticks.length - 1) / 2);
          return (
            <span
              key={tick.index}
              className={cn("absolute whitespace-nowrap text-[11px] text-muted-foreground", !keep && "max-sm:hidden")}
              style={{
                left: `${left}%`,
                transform: i === 0 && left < 5 ? "none" : i === ticks.length - 1 && left > 95 ? "translateX(-100%)" : "translateX(-50%)",
              }}
            >
              {tick.label}
            </span>
          );
        })}
      </div>

      <ChartTable
        heading={tableHeading}
        columns={series.map((s) => s.label)}
        rows={titles.map((title, i) => ({ key: `${i}`, title, values: series.map((s) => s.formatted[i]) }))}
      />
    </figure>
  );
}
