import { use } from "react";

import { RestoreMenu } from "@/components/audit/restore-button";
import { RowLink } from "@/components/row-link";
import { eventSummary, eventTitle } from "@/lib/audit-describe";
import { formatTime, today } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import type { AuditEvent } from "@/server/queries";

/** What was done, the details, who and when; a narrow list stacks them. */
const columns =
  "grid min-w-0 flex-1 grid-cols-1 items-baseline gap-x-6 gap-y-0.5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_8rem_4.5rem]";

/** Lines of the audit log under the day they happened, newest first; each links to everything it changed. */
export function AuditList({ events, timeZone }: { events: AuditEvent[]; timeZone: string }) {
  const format = use(getFormat());
  const days = Map.groupBy(events, (event) => today(timeZone, event.at));
  return (
    <div className="@container">
      {/* Headings for the eye; each cell says what it is to a screen reader. */}
      <div aria-hidden="true" className="hidden gap-2 border-b border-border pb-2 text-xs font-medium text-muted-foreground @2xl:flex">
        <span className={columns}>
          <span>What</span>
          <span>Details</span>
          <span>Who</span>
          <span className="text-right">When</span>
        </span>
        <span className="w-9 shrink-0" />
      </div>
      {[...days].map(([day, list], index) => (
        <section key={day} aria-label={format.date(day)}>
          <h2 className={cn("pt-5 pb-1 text-xs font-medium text-muted-foreground", index === 0 && "pt-0 @2xl:pt-5")}>{format.date(day)}</h2>
          <ul className="divide-y divide-border">
            {list.map((event) => (
              <AuditRow key={event.id} event={event} timeZone={timeZone} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AuditRow({ event, timeZone }: { event: AuditEvent; timeZone: string }) {
  const format = use(getFormat());
  const title = eventTitle(event);
  const { name, text } = eventSummary(event, format);
  const who = event.actorName ?? "Not known";
  const time = formatTime(event.at, timeZone);
  return (
    <li className="flex items-start gap-2 py-0.5 @2xl:items-center">
      <RowLink href={`/audit-log/${event.id}`} className={cn(columns, "-mx-2 px-2 py-2")}>
        <span className="min-w-0 text-sm font-medium break-words">{title}</span>
        <span className="min-w-0 text-sm break-words">
          {name && <span>{name}</span>}
          {name && text && <span className="text-muted-foreground"> · </span>}
          {text && <span className="text-muted-foreground">{text}</span>}
        </span>
        <span className="truncate text-xs text-muted-foreground @2xl:text-sm">
          <span className="sr-only">By </span>
          {who}
          <span className="@2xl:hidden"> · {time}</span>
        </span>
        <span className="hidden text-right text-sm whitespace-nowrap text-muted-foreground tabular-nums @2xl:block">{time}</span>
      </RowLink>
      <span className="w-9 shrink-0">{event.restorable && <RestoreMenu eventId={event.id} name={name ?? "it"} />}</span>
    </li>
  );
}
