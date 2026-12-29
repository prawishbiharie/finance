import Link from "next/link";

import { controlSurface } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

/**
 * A row of linked options where one is current (views, periods, filters) on the page background.
 * Inside a card, where the options change what the card shows, use `SegmentedControl` or tabs.
 */
export function SegmentedNav({
  label,
  items,
  className,
}: {
  label: string;
  items: { href: string; label: string; active: boolean }[];
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn("inline-flex max-w-full shrink-0 self-start overflow-x-auto [scrollbar-width:none]", controlSurface, className)}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "relative shrink-0 rounded-md px-3 py-1 after:absolute after:inset-x-0 after:-inset-y-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            item.active && "bg-nav-active text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
