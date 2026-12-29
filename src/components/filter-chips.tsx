import { X } from "lucide-react";
import Link from "next/link";

import { TagChip } from "@/components/tag-chip";
import { type IsoDate } from "@/lib/dates";
import type { Format } from "@/lib/format";

/** A filter that is on: `href` is the page without it. A tag's `color` makes it look like the tag. */
export type Chip = { label: string; href: string; color?: string };

/** "Dec 1, 2026 – Dec 31, 2026", or the one side that is set. */
export function periodLabel({ from, to }: { from?: IsoDate; to?: IsoDate }, format: Format) {
  if (from && to) return from === to ? format.date(from) : `${format.date(from)} – ${format.date(to)}`;
  return from ? `From ${format.date(from)}` : `Until ${format.date(to!)}`;
}

/** One removable chip per active filter, above the list they apply to. */
export function FilterChips({ chips, clearHref }: { chips: Chip[]; clearHref: string }) {
  if (chips.length === 0) return null;
  return (
    <div role="group" aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      {chips.map(({ label, href, color }) =>
        color ? (
          <Link
            key={href}
            href={href}
            aria-label={`Remove tag filter ${label}`}
            className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <TagChip name={label} color={color} className="py-1 pr-1.5 hover:bg-accent">
              <X className="size-3 text-muted-foreground" aria-hidden="true" />
            </TagChip>
          </Link>
        ) : (
          <Link
            key={href}
            href={href}
            aria-label={`Remove filter ${label}`}
            className="inline-flex max-w-64 items-center gap-1.5 rounded-full border border-border bg-background py-1 pl-2.5 pr-1.5 text-xs font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="truncate">{label}</span>
            <X className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        ),
      )}
      <Link href={clearHref} className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        Clear all
      </Link>
    </div>
  );
}
