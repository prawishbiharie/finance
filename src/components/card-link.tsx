import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { hitArea } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

/** "All →": the quiet link to a card's full page, for a card header's `CardAction`. */
export function CardLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "group/card-link relative -my-0.5 flex min-h-6 items-center gap-1 rounded-sm text-sm leading-5 whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        hitArea,
        className,
      )}
    >
      {children}
      <ArrowRight className="size-3.5 transition-transform group-hover/card-link:translate-x-0.5" aria-hidden="true" />
    </Link>
  );
}
