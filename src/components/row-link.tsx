import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * A whole list row as one link, with the shared hover and focus look. Layout (padding, gaps,
 * what sits inside) stays with the list; the focus ring is inset so a card's edge never clips it.
 */
export function RowLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "rounded-md outline-none transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        className,
      )}
      {...props}
    />
  );
}
