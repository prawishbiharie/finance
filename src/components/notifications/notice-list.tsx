"use client";

import { ChevronRight, Clock, MoreHorizontal, RotateCcw, X } from "lucide-react";
import Link from "next/link";

import { useFormat } from "@/components/format";
import { PayeeAvatar } from "@/components/payee-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { hideNotice, showNotice } from "@/server/actions";
import type { Notice } from "@/server/notifications";

/** Notifications, each leading to what it is about, where it is dealt with. `compact` for narrow places like a widget. */
export function NoticeList({ notices, compact }: { notices: (Notice & { until?: string | null })[]; compact?: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {notices.map((notice) => (
        <NoticeRow key={notice.key} notice={notice} compact={compact} />
      ))}
    </ul>
  );
}

function NoticeRow({ notice, compact }: { notice: Notice & { until?: string | null }; compact?: boolean }) {
  const format = useFormat();
  const toast = useToast();
  const hidden = notice.until !== undefined;

  async function run(action: Promise<{ ok: boolean; error?: string }>, done: string) {
    const result = await action;
    if (result.ok) toast.success(done);
    else toast.error(result.error!);
  }

  return (
    <li className={cn("flex items-center gap-2 py-1", hidden && "opacity-70")}>
      <Link href={notice.href} className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60">
        {notice.icon ? (
          <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm">
            {notice.icon}
          </span>
        ) : (
          <PayeeAvatar name={notice.title} />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className={cn("text-sm font-medium", compact && "line-clamp-2")}>{notice.title}</span>
            {notice.badge && <Badge variant="outline">{notice.badge}</Badge>}
          </span>
          <span className={cn("text-xs text-muted-foreground", compact && "line-clamp-2")}>
            {hidden ? (notice.until ? `Snoozed until ${format.nearDate(notice.until)}` : "Dismissed") : notice.detail}
          </span>
        </span>
        {(notice.amount || notice.when) && (
          <span className="flex shrink-0 flex-col items-end">
            {notice.amount && <span className={cn("text-sm font-medium tabular-nums", notice.income && "text-success")}>{notice.amount}</span>}
            {notice.when && <span className={cn("text-xs text-muted-foreground", notice.late && "text-destructive")}>{notice.when}</span>}
          </span>
        )}
        {!compact && <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden="true" />}
      </Link>
      {hidden ? (
        <Button variant="outline" size="sm" onClick={() => run(showNotice(notice.key), "Shown again")}>
          <RotateCcw className="size-4" /> Show again
        </Button>
      ) : (
        <Menu>
          <MenuTrigger render={<Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" aria-label={`Actions for ${notice.title}`} />}>
            <MoreHorizontal className="size-4" />
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem onClick={() => run(hideNotice(notice.key, 1), "Snoozed until tomorrow")}>
              <Clock className="size-4" /> Snooze until tomorrow
            </MenuItem>
            <MenuItem onClick={() => run(hideNotice(notice.key, 7), "Snoozed for a week")}>
              <Clock className="size-4" /> Snooze for a week
            </MenuItem>
            <MenuItem onClick={() => run(hideNotice(notice.key, null), "Dismissed")}>
              <X className="size-4" /> Dismiss
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    </li>
  );
}
