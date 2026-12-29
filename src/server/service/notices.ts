import "server-only";

import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { db } from "@/db";
import { financeNoticeSettings, financeNoticeState } from "@/db/schema/ledger";
import { defaultNoticeSettings } from "@/lib/notices";
import type { noticeSchema } from "@/lib/schemas";

/*
 * What someone wants to see is theirs alone: `userId` is the person who is signed in. What they
 * chose counts in every workspace, what they snoozed only in the one it was about.
 */

export async function getNoticeSettings(userId: string) {
  const [settings] = await db.select().from(financeNoticeSettings).where(eq(financeNoticeSettings.userId, userId));
  return settings ?? defaultNoticeSettings;
}

export async function updateNoticeSettings(userId: string, input: z.output<typeof noticeSchema>) {
  await db.insert(financeNoticeSettings).values({ userId, ...input }).onConflictDoUpdate({ target: financeNoticeSettings.userId, set: input });
}

/** Hides a notification from one person: until a day, or for good with `until` null. */
export async function hideNotice(workspaceId: string, userId: string, key: string, until: string | null) {
  await db
    .insert(financeNoticeState)
    .values({ workspaceId, userId, key, until })
    .onConflictDoUpdate({ target: [financeNoticeState.workspaceId, financeNoticeState.userId, financeNoticeState.key], set: { until } });
}

export async function showNotice(workspaceId: string, userId: string, key: string) {
  await db
    .delete(financeNoticeState)
    .where(and(eq(financeNoticeState.workspaceId, workspaceId), eq(financeNoticeState.userId, userId), eq(financeNoticeState.key, key)));
}
