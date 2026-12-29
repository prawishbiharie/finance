import { use } from "react";

import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";

/**
 * What a meter shows, by colour: green while things are fine (`good`, and `reached` for a goal
 * met), amber when spending runs ahead of the month (`near`), red once it is gone past (`over`).
 */
export type MeterTone = "good" | "near" | "over" | "reached";

const tones: Record<MeterTone, string> = {
  good: "bg-success",
  near: "bg-warning-fill",
  over: "bg-destructive",
  reached: "bg-success",
};

/**
 * A slim bar on a track for how far `value` has come towards `max`: budgets spent, goals saved.
 * It fills up to 100% and stays full past `max`, so callers set `tone` to show "over".
 * Server-safe (no client JS); screen readers get a meter with the real percentage.
 */
export function MeterBar({
  value,
  max,
  label,
  valueText,
  tone = "good",
  size = "md",
  className,
}: {
  value: bigint;
  /** Nothing to measure against (no budget): the bar stays empty. */
  max: bigint | null;
  /** What is measured, e.g. "Groceries budget". */
  label: string;
  /** Read out instead of the percentage, e.g. "No budget". */
  valueText?: string;
  tone?: MeterTone;
  size?: "sm" | "md";
  className?: string;
}) {
  // Basis points keep the maths in bigint until the end.
  const percent = max && max > 0n ? Number((value * 10_000n) / max) / 100 : 0;
  const width = Math.max(0, Math.min(100, percent));
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      aria-valuetext={valueText ?? `${Math.round(percent)}%`}
      className={cn("block w-full overflow-hidden rounded-full bg-muted", size === "sm" ? "h-1.5" : "h-2", className)}
    >
      <span className={cn("block h-full rounded-full", tones[tone])} style={{ width: `${width}%` }} />
    </span>
  );
}

/**
 * A name with "€120 of €300" beside it and a meter under it: a budget line or a goal. Without a
 * target it shows the amount alone over an empty track.
 */
export function ProgressRow({
  name,
  amount,
  target,
  currency,
  tone = "good",
  size = "sm",
  noTarget = "No budget",
  meterLabel,
  className,
}: {
  name: React.ReactNode;
  amount: bigint;
  target: bigint | null;
  currency: string;
  tone?: MeterTone;
  size?: "sm" | "md";
  /** Read out for the meter when there is no target. */
  noTarget?: string;
  /** Names the meter ("Groceries budget"). */
  meterLabel: string;
  className?: string;
}) {
  const format = use(getFormat());
  return (
    <div className={cn("flex flex-col", size === "sm" ? "gap-1" : "gap-1.5", className)}>
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{name}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          <span className={tone === "over" ? "text-destructive" : "text-foreground"}>{format.money(amount, currency)}</span>
          {target !== null && <> of {format.money(target, currency)}</>}
        </span>
      </span>
      <MeterBar
        size={size}
        value={amount}
        max={target}
        label={meterLabel}
        valueText={target === null ? noTarget : undefined}
        tone={tone}
      />
    </div>
  );
}
