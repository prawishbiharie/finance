"use client";

import { Download } from "lucide-react";
import { useState } from "react";

import { categoricalColors } from "@/components/charts/categorical";
import { StackedBar } from "@/components/charts/stacked-bar";
import { useFormat } from "@/components/format";
import { MissingRates } from "@/components/missing-rates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { toUnits } from "@/lib/money";
import { percentOf } from "@/lib/percent";
import { cn } from "@/lib/utils";

/** `color` is the group's slot in the categorical colours. */
export type SummaryRow = { label: string; amount: string; color: number };

type Mode = "totals" | "percent";

/** Share of `part` in `whole`; nothing below zero (an overdrawn group has no share of what you have). */
function share(part: bigint, whole: bigint) {
  return whole > 0n && part > 0n ? (percentOf(part, whole) ?? 0) : 0;
}

function Section({
  title,
  rows,
  total,
  mode,
  currency,
}: {
  title: string;
  rows: SummaryRow[];
  total: bigint;
  mode: Mode;
  currency: string;
}) {
  const format = useFormat();
  // An overdrawn group would push the others past 100% of the total.
  const whole = rows.reduce((sum, row) => (toUnits(row.amount) > 0n ? sum + toUnits(row.amount) : sum), 0n);
  return (
    <section className="flex flex-col gap-2.5 border-t border-border p-5">
      <h3 className="flex items-baseline justify-between gap-3 text-sm font-medium">
        {title}
        <span className="text-muted-foreground tabular-nums">{format.money(total, currency)}</span>
      </h3>
      <StackedBar
        parts={rows.map((row) => ({
          key: row.label,
          percent: share(toUnits(row.amount), whole),
          className: categoricalColors[row.color].fill,
        }))}
      />
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.map((row) => {
            const units = toUnits(row.amount);
            const percent = share(units, whole);
            return (
              <li key={row.label} className="flex items-center gap-2 text-sm">
                <span className={cn("size-2.5 shrink-0 rounded-full", categoricalColors[row.color].fill)} aria-hidden="true" />
                <span className="min-w-0 text-muted-foreground">{row.label}</span>
                <span className="ml-auto shrink-0 tabular-nums">
                  {mode === "totals" ? format.money(units, currency) : format.percent(percent)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** What you have and what you owe, by group, as amounts or as shares of each side. */
export function AccountsSummary({
  assets,
  liabilities,
  currency,
  missing,
  exportHref,
}: {
  assets: SummaryRow[];
  liabilities: SummaryRow[];
  currency: string;
  missing: string[];
  /** Today's balances as a CSV file. */
  exportHref: string;
}) {
  const [mode, setMode] = useState<Mode>("totals");
  const sum = (rows: SummaryRow[]) => rows.reduce((total, row) => total + toUnits(row.amount), 0n);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <h2 className="text-base font-semibold">Summary</h2>
        <SegmentedControl
          label="Show as"
          value={mode}
          onValueChange={setMode}
          items={[
            { value: "totals", label: "Totals" },
            { value: "percent", label: "Percent" },
          ]}
        />
      </div>
      <Section title="Assets" rows={assets} total={sum(assets)} mode={mode} currency={currency} />
      <Section title="Liabilities" rows={liabilities} total={sum(liabilities)} mode={mode} currency={currency} />
      <div className="flex flex-col gap-3 border-t border-border p-5">
        <MissingRates variant="note" currencies={missing} base={currency} />
        {/* A plain `<a download>`: the browser saves the response and the page stays. */}
        <Button variant="outline" className="w-full" render={<a href={exportHref} download />}>
          <Download className="size-4" /> Download CSV
        </Button>
      </div>
    </Card>
  );
}
