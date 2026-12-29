import { Disclosure } from "@/components/disclosure";
import type { ChartScale } from "@/lib/chart-scale";
import { cn } from "@/lib/utils";

/*
 * The pieces every chart is built from, so bars and lines read as one system: the same legend,
 * axis, gridlines, tooltip and table view. Plain components (no hooks): usable from server
 * components and from the interactive charts alike.
 */

/** Width of the y-axis labels; the x-axis labels start after it. */
export const AXIS_WIDTH = "w-14";
export const AXIS_OFFSET = "ml-14";

/**
 * How a series is drawn. `bar` is a filled square (`className` is a fill, "bg-chart-1"); `line`
 * and `dashed` are a short stroke (`className` is a stroke, "stroke-chart-1"). A dashed line
 * reads apart from a solid one without relying on colour.
 */
export type SeriesMark = { kind: "bar" | "line" | "dashed"; className: string };

export function SeriesSwatch({ mark, size = "md" }: { mark: SeriesMark; size?: "sm" | "md" }) {
  if (mark.kind === "bar") {
    return <span className={cn("shrink-0 rounded-[3px]", size === "sm" ? "size-2" : "size-2.5", mark.className)} aria-hidden="true" />;
  }
  const width = size === "sm" ? 12 : 16;
  return (
    <svg width={width} height="8" aria-hidden="true" className="shrink-0 overflow-visible">
      <line
        x1="0"
        x2={width}
        y1="4"
        y2="4"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={mark.kind === "dashed" ? "3 3" : undefined}
        className={mark.className}
      />
    </svg>
  );
}

/** One entry per series. Shown for two or more series; the text stays in the text colours. */
export function ChartLegend({ items }: { items: { label: string; mark: SeriesMark }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <SeriesSwatch mark={item.mark} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** The y-axis labels, beside the plot. Decorative: the table view carries the numbers. */
export function ChartAxis({ scale, format }: { scale: ChartScale; format: (value: number) => string }) {
  return (
    <div className={cn("relative shrink-0 text-[11px] text-muted-foreground tabular-nums", AXIS_WIDTH)} aria-hidden="true">
      {scale.ticks.map((value) => (
        <span key={value} className="absolute right-2 translate-y-1/2" style={{ bottom: `${scale.at(value) * 100}%` }}>
          {format(value)}
        </span>
      ))}
    </div>
  );
}

/** Recessive horizontal gridlines; the zero line a touch stronger. Place inside the plot. */
export function ChartGridlines({ scale }: { scale: ChartScale }) {
  return scale.ticks.map((value) => (
    <span
      key={value}
      aria-hidden="true"
      className={cn("absolute inset-x-0 border-t", value === 0 ? "border-input" : "border-border/70")}
      style={{ bottom: `${scale.at(value) * 100}%` }}
    />
  ));
}

/**
 * The hover card: a title, then one row per series with its swatch and value, and an optional
 * note. `position` is the anchor's left edge in percent; the card flips sides near the edges.
 */
export function ChartTooltip({
  position,
  title,
  rows,
  note,
  id,
}: {
  position: number;
  title: string;
  rows: { label: string; value: string; mark: SeriesMark }[];
  note?: string;
  /** Set when an element points at the tooltip with aria-describedby. */
  id?: string;
}) {
  return (
    <div
      id={id}
      role={id ? "tooltip" : "presentation"}
      className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
      style={{
        left: `${position}%`,
        transform: `translateX(${position < 20 ? "8px" : position > 80 ? "calc(-100% - 8px)" : "-50%"})`,
      }}
    >
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <SeriesSwatch mark={row.mark} size="sm" />
            {row.label}
          </span>
          <span className="tabular-nums">{row.value}</span>
        </p>
      ))}
      {note && <p className="mt-1 border-t border-border pt-1 text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Every value of the chart as a table, folded away under it. */
export function ChartTable({
  heading,
  columns,
  rows,
}: {
  /** The first column's heading ("Date", "Month"). */
  heading: string;
  /** One heading per series. */
  columns: string[];
  rows: { key: string; title: string; values: (string | null)[] }[];
}) {
  return (
    <Disclosure size="sm" summary="Show as table" openSummary="Hide table">
      <div className="mt-2 max-h-72 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-background">
            <tr className="border-b border-border text-left text-muted-foreground">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {heading}
              </th>
              {columns.map((column) => (
                <th key={column} scope="col" className="py-1.5 pr-3 text-right font-medium">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border last:border-0">
                <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                  {row.title}
                </th>
                {row.values.map((value, i) => (
                  <td key={columns[i]} className="py-1.5 pr-3 text-right tabular-nums">
                    {value ?? "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Disclosure>
  );
}

/**
 * A horizontal bar for a share or a size compared with others (no track: it is a magnitude,
 * not progress towards a target, which is what `MeterBar` is for). Anything above zero gets
 * at least a sliver, so it never looks like nothing.
 */
export function ShareBar({
  percent,
  className = "bg-chart-1",
  size = "md",
}: {
  /** 0–100: the bar's length. */
  percent: number;
  /** Fill class, matching the series colour elsewhere on the page. */
  className?: string;
  size?: "sm" | "md";
}) {
  const width = percent > 0 ? Math.min(100, Math.max(percent, 1)) : 0;
  return (
    <span className={cn("block w-full", size === "sm" ? "h-1.5" : "h-2")} aria-hidden="true">
      <span className={cn("block h-full rounded-r-[4px]", className)} style={{ width: `${width}%` }} />
    </span>
  );
}
