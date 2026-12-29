import { CircleCheck, Settings2 } from "lucide-react";
import Link from "next/link";

import { AppPage } from "@/components/layout/app-page";
import { NoticeList } from "@/components/notifications/notice-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { noticeGroupKeys, noticeGroups } from "@/lib/notices";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import { loadNotices } from "@/server/notifications";
import { requireFinance } from "@/server/queries";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { workspaceId, user, today } = await requireFinance();
  const { shown, hidden } = await loadNotices(workspaceId, user.id, today, await getFormat());

  return (
    <AppPage
      title="Notifications"
      description="What needs you, and what is coming. Each one goes away once it is dealt with."
      actions={
        <Button variant="outline" className="max-sm:px-2.5" render={<Link href="/settings/notifications" />}>
          <Settings2 className="size-4" />
          <span className="max-sm:sr-only">Settings</span>
        </Button>
      }
    >
      {shown.length === 0 && (
        <Card>
          <CardContent className="pt-5">
            <EmptyState icon={<CircleCheck className="size-5" />} title="You are all caught up" description="Nothing needs you right now." className="border-0 py-8" />
          </CardContent>
        </Card>
      )}
      {noticeGroupKeys.map((group) => {
        const notices = shown.filter((n) => n.group === group);
        if (notices.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`notices-${group}`} className="flex flex-col gap-2">
            <h2 id={`notices-${group}`} className={cn("text-sm font-medium text-muted-foreground", group === "now" && "text-destructive")}>
              {noticeGroups[group]} · {notices.length}
            </h2>
            <Card>
              <CardContent className="py-1">
                <NoticeList notices={notices} />
              </CardContent>
            </Card>
          </section>
        );
      })}
      {hidden.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer rounded-sm text-sm font-medium text-muted-foreground">Snoozed and dismissed · {hidden.length}</summary>
          <Card className="mt-2">
            <CardContent className="py-1">
              <NoticeList notices={hidden} />
            </CardContent>
          </Card>
        </details>
      )}
    </AppPage>
  );
}
