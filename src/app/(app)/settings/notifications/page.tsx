import { io } from "next/cache";

import { NoticeSettingsForm } from "@/components/settings/notice-settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { NoticeKind } from "@/lib/notices";
import { requireSession } from "@/lib/session";
import { getNoticeSettings } from "@/server/service";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { user } = await requireSession();
  await io();
  const { noticeDays, noticeIncome, noticeOff } = await getNoticeSettings(user.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notify me about</CardTitle>
        <CardDescription>What you see on the Notifications page and the dashboard. Only for you.</CardDescription>
      </CardHeader>
      <CardContent>
        <NoticeSettingsForm defaults={{ noticeDays, noticeIncome, noticeOff: noticeOff as NoticeKind[] }} />
      </CardContent>
    </Card>
  );
}
