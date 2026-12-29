import Link from "next/link";
import { use } from "react";

import { Money } from "@/components/money";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { eventTitle } from "@/lib/audit-describe";
import { getFormat } from "@/server/format";
import type { changesSinceCheck } from "@/server/queries";

const SHOWN = 25;

/** Why a past check no longer matches: what was changed since, adding up to the difference. */
export function CheckChanges({
  changes,
  unexplained,
  check,
  currency,
  timeZone,
}: Awaited<ReturnType<typeof changesSinceCheck>> & { check: { date: string; off: bigint }; currency: string; timeZone: string }) {
  const format = use(getFormat());
  const rest = changes.slice(SHOWN);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Changed since this check</CardTitle>
        <CardDescription>
          The check of {format.date(check.date)} matched when you made it. These changes put it {format.money(check.off, currency, { sign: "never" })} off. Correct
          what is wrong, or check this date again.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="-my-2.5 divide-y divide-border text-sm">
          {changes.slice(0, SHOWN).map(({ entryId, description, date, difference, event }) => (
            <li key={entryId} className="flex items-baseline justify-between gap-4 py-2.5">
              <span className="min-w-0">
                <Link href={`/audit-log/${event.id}`} className="font-medium break-words underline-offset-4 hover:underline">
                  {description}
                </Link>
                <span className="text-muted-foreground"> · {format.date(date)}</span>
                <span className="block text-xs text-muted-foreground">
                  {eventTitle({ action: event.action, total: 1 })} · {event.actorName ?? "Not known"} · {format.dateTime(event.at, timeZone)}
                </span>
              </span>
              <Money value={difference} currency={currency} sign="exceptZero" className="shrink-0" />
            </li>
          ))}
          {rest.length > 0 && (
            <li className="flex items-baseline justify-between gap-4 py-2.5 text-muted-foreground">
              <span>{rest.length} more, together</span>
              <Money value={rest.reduce((sum, one) => sum + one.difference, 0n)} currency={currency} sign="exceptZero" className="shrink-0" />
            </li>
          )}
          {unexplained !== 0n && (
            <li className="flex items-baseline justify-between gap-4 py-2.5 text-muted-foreground">
              <span>Changed before the audit log began</span>
              <Money value={unexplained} currency={currency} sign="exceptZero" className="shrink-0" />
            </li>
          )}
        </ul>
      </CardContent>
    </Card>
  );
}
