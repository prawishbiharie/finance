import { Fit } from "@/components/fit";
import { cn } from "@/lib/utils";

/**
 * A headline number: what it is, the figure, and a short note under it. `lg` is a page's main
 * figure (net worth, left to budget); `md` a card's or a tile's. Set `heading` when the label
 * names its card, so it is announced as the card's heading.
 */
export function KeyFigure({
  label,
  value,
  note,
  size = "md",
  heading = false,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  note?: React.ReactNode;
  size?: "md" | "lg";
  heading?: boolean;
  className?: string;
}) {
  const Label = heading ? "h3" : "p";
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <Label className="text-sm text-muted-foreground">{label}</Label>
      {/* Proportional figures read better at display size; tabular only in columns. */}
      <div className={cn("font-semibold tracking-tight [&_*]:normal-nums", size === "lg" ? "text-3xl" : "text-2xl")}>
        <Fit>{value}</Fit>
      </div>
      {note && <div className={cn("text-muted-foreground", size === "lg" ? "text-sm" : "text-xs")}>{note}</div>}
    </div>
  );
}
