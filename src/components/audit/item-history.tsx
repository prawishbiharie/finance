import Link from "next/link";

import { ChangedValue } from "@/components/audit/audit-items";
import { eventTitle, itemSummary } from "@/lib/audit-describe";
import { getFormat } from "@/server/format";
import { itemHistory } from "@/server/queries";

/** What happened to one item, newest first, down to when it was added. */
export async function ItemHistory({ workspaceId, id, createdAt, timeZone }: { workspaceId: string; id: string; createdAt: Date; timeZone: string }) {
  const format = await getFormat();
  const { events, more } = await itemHistory(workspaceId, id, format);
  const logged = more || events.some((event) => event.items.some((item) => item.id === id && item.what === "added"));
  return (
    <ul className="divide-y divide-border text-sm">
      {events.map((event) => (
        <li key={event.id} className="flex flex-col gap-1 py-2.5">
          <span className="flex flex-wrap items-baseline justify-between gap-x-4">
            <Link href={`/audit-log/${event.id}`} className="font-medium underline-offset-4 hover:underline">
              {eventTitle({ action: event.action, total: 1 })}
            </Link>
            <span className="text-xs text-muted-foreground">
              {event.actorName ?? "Not known"} · {format.dateTime(event.at, timeZone)}
            </span>
          </span>
          {event.items.map((item) =>
            item.what === "changed" ? (
              item.lines.map(({ label, before, after }, index) => (
                <span key={`${item.id} ${index}`} className="break-words">
                  <span className="text-muted-foreground">{label}: </span>
                  <ChangedValue before={before} after={after} />
                </span>
              ))
            ) : (
              <span key={item.id} className="break-words text-muted-foreground">
                {[item.id !== id && item.name, itemSummary(item)].filter(Boolean).join(" · ")}
              </span>
            ),
          )}
        </li>
      ))}
      {more && (
        <li className="py-2.5">
          <Link href={`/audit-log?item=${id}`} className="font-medium underline-offset-4 hover:underline">
            Everything before that
          </Link>
        </li>
      )}
      {!logged && (
        <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
          <span className="font-medium">Added</span>
          <span className="text-xs text-muted-foreground">Before the audit log · {format.dateTime(createdAt, timeZone)}</span>
        </li>
      )}
    </ul>
  );
}
