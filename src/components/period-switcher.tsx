import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { controlSurface } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

const arrow = "relative size-7 after:absolute after:-inset-1";

/** "‹ December 2026 ›": steps a month or year back and forth through links. */
export function PeriodSwitcher({
  label,
  unit,
  previousHref,
  nextHref,
  className,
}: {
  label: string;
  /** "month" or "year", for the arrows' accessible names. */
  unit: string;
  previousHref: string;
  /** Omitted when the next period has not started yet. */
  nextHref?: string;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-1", controlSurface, className)}>
      <Button variant="ghost" size="icon" className={arrow} render={<Link href={previousHref} aria-label={`Previous ${unit}`} />}>
        <ChevronLeft className="size-4" />
      </Button>
      <span className="min-w-32 px-1 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {label}
      </span>
      {nextHref ? (
        <Button variant="ghost" size="icon" className={arrow} render={<Link href={nextHref} aria-label={`Next ${unit}`} />}>
          <ChevronRight className="size-4" />
        </Button>
      ) : (
        <Button variant="ghost" size="icon" className={arrow} disabled aria-label={`Next ${unit}`}>
          <ChevronRight className="size-4" />
        </Button>
      )}
    </div>
  );
}
