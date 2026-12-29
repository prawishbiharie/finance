
/** A 30-day move in a rate. Neutral in colour: whether it is good news depends on which way you trade. */
export function RateChange({ change }: { change: number | null }) {
  const format = use(getFormat());
  if (change === null) return <span className="text-muted-foreground">—</span>;
  // The arrow follows what is shown: a move too small to show is no move.
  const shown = Math.round(change * 10) / 10;
  return (
    <span className="tabular-nums text-muted-foreground">
      <span aria-hidden="true">{shown > 0 ? "↑ " : shown < 0 ? "↓ " : ""}</span>
      <span className="sr-only">{shown > 0 ? "up " : shown < 0 ? "down " : ""}</span>
      {format.percent(Math.abs(shown))}
    </span>
  );
}import { getFormat } from "@/server/format";
import { use } from "react";
