import { ChevronRight } from "lucide-react";

import { hitArea } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

/**
 * Show-and-hide without JavaScript (a `<details>`): a chevron and a label that can change when
 * open ("Show 4 unbudgeted" / "Hide 4 unbudgeted"). `sm` for small print such as a chart's table.
 */
export function Disclosure({
  summary,
  openSummary,
  size = "md",
  className,
  children,
}: {
  summary: React.ReactNode;
  /** The label while open; the same as `summary` when left out. */
  openSummary?: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <details className={cn("group/disclosure", className)}>
      <summary
        className={cn(
          "flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-muted-foreground transition-colors outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
          size === "sm" ? cn("relative py-0.5 text-xs", hitArea) : "-mx-2 my-1 px-2 py-1.5 text-sm hover:bg-accent",
        )}
      >
        <ChevronRight
          className={cn("shrink-0 transition-transform group-open/disclosure:rotate-90", size === "sm" ? "size-3.5" : "size-4")}
          aria-hidden="true"
        />
        {openSummary === undefined ? (
          summary
        ) : (
          <>
            <span className="group-open/disclosure:hidden">{summary}</span>
            <span className="hidden group-open/disclosure:inline">{openSummary}</span>
          </>
        )}
      </summary>
      {children}
    </details>
  );
}
