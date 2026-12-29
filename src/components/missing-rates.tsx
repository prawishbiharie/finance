import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

/**
 * Says which currencies a total leaves out because there is no exchange rate for them yet, with
 * a link to add one. Renders nothing when none are missing. `alert` stands on the page; `note`
 * is small print inside a card.
 */
export function MissingRates({
  currencies,
  base,
  lead = "Totals leave out",
  variant = "alert",
  className,
  children,
}: {
  currencies: Iterable<string>;
  base: string;
  /** How the sentence starts ("Actuals leave out", "This chart leaves out"). */
  lead?: string;
  variant?: "alert" | "note";
  className?: string;
  /** Anything to add after the sentence. */
  children?: React.ReactNode;
}) {
  const list = [...new Set(currencies)];
  if (list.length === 0) return null;
  const text = (
    <>
      {lead} {list.join(", ")}: there is no exchange rate to {base} yet.{" "}
      <Link href="/exchange-rates" className="font-medium underline underline-offset-4">
        Add a rate
      </Link>
      {children && <> {children}</>}
    </>
  );
  return variant === "alert" ? (
    <Alert className={className}>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  ) : (
    <p className={cn("text-xs text-muted-foreground", className)}>{text}</p>
  );
}
