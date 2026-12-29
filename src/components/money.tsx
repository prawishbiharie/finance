"use client";

import { widthOf } from "@/components/fit";
import { useFormat } from "@/components/format";
import { cn } from "@/lib/utils";
import { roundMoney, toUnits } from "@/lib/money";

/**
 * An amount in its currency with tabular digits. Colour has one meaning each (see docs/how-it-works.md): green is
 * money coming in or being on track, red is something to fix. So spending is plain.
 * `tone`: "flow" = green for money coming in; "balance" = red below zero (an overdrawn account,
 * not a debt); "net" = green above zero and red below it, for what is left after spending.
 */
export function Money({
  value,
  currency,
  sign = "auto",
  tone = "none",
  className,
}: {
  value: bigint | string;
  currency: string;
  sign?: "auto" | "always" | "exceptZero" | "never";
  tone?: "none" | "flow" | "balance" | "net";
  className?: string;
}) {
  const format = useFormat();
  const units = roundMoney(typeof value === "bigint" ? value : toUnits(value), currency);
  const negative = units < 0n;
  const text = format.money(units, currency, { sign });
  return (
    <span
      style={widthOf(text)}
      className={cn(
        "tabular-nums whitespace-nowrap",
        (tone === "flow" || tone === "net") && units > 0n && "text-success",
        (tone === "balance" || tone === "net") && negative && "text-destructive",
        className,
      )}
    >
      {text}
    </span>
  );
}

/**
 * A change in an amount. Green when it is good news: `good` says which way that is (more savings
 * is, more debt is not). The other way stays plain. Adds the percentage when given.
 */
export function Delta({
  value,
  currency,
  good = "up",
  percent,
  zeroLabel = "No change",
  arrow = false,
  className,
}: {
  value: bigint;
  currency: string;
  good?: "up" | "down";
  percent?: number | null;
  zeroLabel?: string;
  /** Says the direction with an arrow in place of the sign. */
  arrow?: boolean;
  className?: string;
}) {
  const format = useFormat();
  const better = good === "up" ? value > 0n : value < 0n;
  return (
    <span
      className={cn(
        "tabular-nums",
        value === 0n ? "text-muted-foreground" : better && "text-success",
        className,
      )}
    >
      {arrow && value !== 0n && (
        <>
          <span aria-hidden="true">{value > 0n ? "↑ " : "↓ "}</span>
          <span className="sr-only">{value > 0n ? "up " : "down "}</span>
        </>
      )}
      {value === 0n ? zeroLabel : format.money(value, currency, { sign: arrow ? "never" : "exceptZero" })}
      {value !== 0n && percent != null && ` (${format.percent(arrow ? Math.abs(percent) : percent, { sign: !arrow })})`}
    </span>
  );
}

/** Several currencies, one per line (a multi-currency balance). Shows a dash when empty. */
export function MoneyList({
  amounts,
  tone,
  className,
}: {
  amounts: Map<string, bigint>;
  tone?: "none" | "flow" | "balance";
  className?: string;
}) {
  const entries = [...amounts].filter(([, units]) => units !== 0n);
  if (entries.length === 0) return <span className={cn("text-muted-foreground", className)}>—</span>;
  return (
    <span className={cn("flex flex-col items-end", className)}>
      {entries.map(([currency, units]) => (
        <Money key={currency} value={units} currency={currency} tone={tone} />
      ))}
    </span>
  );
}
