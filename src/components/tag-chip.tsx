import { tagDot } from "@/lib/tags";
import { cn } from "@/lib/utils";

/** A tag's colour dot and name. The name always shows, so the colour never carries meaning alone. */
export function TagChip({
  name,
  color,
  className,
  children,
}: {
  name: string;
  color: string;
  className?: string;
  /** Extra content after the name, such as a remove button. */
  children?: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-40 items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground",
        className,
      )}
    >
      <span className={cn("size-2 shrink-0 rounded-full", tagDot(color))} aria-hidden="true" />
      <span className="truncate">{name}</span>
      {children}
    </span>
  );
}
