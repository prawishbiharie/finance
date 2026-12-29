import { PayeeAvatar } from "@/components/payee-avatar";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * The layout of one item's page (a transaction, account, recurring item or goal): a wide main
 * column, opening with a `SummaryCard`, and a narrow side column for extras. They stack on small
 * screens, where `below`, a long list for the main column, comes after the extras. Beside such a
 * list the extras stay in sight, and scroll by themselves when they are taller than the window.
 */
export function DetailLayout({ side, below, children }: { side?: React.ReactNode; below?: React.ReactNode; children: React.ReactNode }) {
  return (
    // The second row takes what is left, so a tall side column leaves no gap above `below`.
    <div className={cn("grid grid-cols-1 items-start gap-6 xl:grid-cols-3", below && "xl:grid-rows-[auto_1fr]")}>
      {/* With no extras to show, as for a new payee, it has the whole width. */}
      <div className="flex min-w-0 flex-col gap-6 xl:col-span-2 xl:only:col-span-3 xl:has-[+:empty]:col-span-3">{children}</div>
      {side && (
        <div
          className={cn(
            "flex min-w-0 flex-col gap-6 empty:hidden",
            below && "sm:max-xl:grid sm:max-xl:items-start sm:max-xl:has-[>:nth-child(2)]:grid-cols-2",
            below && "xl:sticky xl:top-24 xl:col-start-3 xl:row-span-2 xl:row-start-1 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto",
          )}
        >
          {side}
        </div>
      )}
      {below && <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">{below}</div>}
    </div>
  );
}

/** The item at a glance: its name and main figure, a chart of that figure if it has one, `Detail` rows, then its actions. */
export function SummaryCard({
  title,
  subtitle,
  avatar,
  mark,
  figure,
  badge,
  chart,
  actions,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** What the avatar's letter comes from; the title by default. */
  avatar?: string;
  /** Shown in place of the letter: an account's or a goal's icon. */
  mark?: React.ReactNode;
  figure: React.ReactNode;
  badge?: React.ReactNode;
  chart?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-3">
            {mark ?? <PayeeAvatar name={avatar || title} className="size-11 text-base" />}
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight break-words">{title}</h1>
              {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
            </div>
          </div>
          <div className="flex flex-col items-start gap-1 max-sm:w-full sm:ml-auto sm:items-end">
            <div className="text-2xl font-semibold tracking-tight">{figure}</div>
            {badge}
          </div>
        </div>
        {chart}
        {children && <DetailList className="border-t border-border">{children}</DetailList>}
        {actions && <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4 empty:hidden">{actions}</div>}
      </CardContent>
    </Card>
  );
}

/** `Detail` rows: in a `SummaryCard`, or in a card of their own at the side. */
export function DetailList({ className, children }: { className?: string; children: React.ReactNode }) {
  return <dl className={cn("@container divide-y divide-border text-sm", className)}>{children}</dl>;
}

/** One label and value of a `DetailList`. */
export function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-2.5 @md:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
