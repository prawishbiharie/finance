import { KeyFigure } from "@/components/key-figure";
import { RowLink } from "@/components/row-link";
import { cn } from "@/lib/utils";

/** A `KeyFigure` on its own card, for a row of them (KPIs). Links through when `href` is set. */
export function StatTile({
  label,
  value,
  note,
  href,
  className,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  href?: string;
  className?: string;
}) {
  const classes = cn("block rounded-xl border border-card-border bg-background p-5 shadow-card", className);
  const figure = <KeyFigure label={label} value={value} note={note} />;
  return href ? (
    <RowLink href={href} className={cn(classes, "rounded-xl hover:bg-accent/50 focus-visible:bg-background")}>
      {figure}
    </RowLink>
  ) : (
    <div className={classes}>{figure}</div>
  );
}
