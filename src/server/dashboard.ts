import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { financeDashboard } from "@/db/schema";
import { toLayout, type DashboardLayout } from "@/lib/dashboard";

const mine = (workspaceId: string, userId: string) => and(eq(financeDashboard.workspaceId, workspaceId), eq(financeDashboard.userId, userId));

/** How this person arranged the dashboard of this workspace. */
export async function getDashboardLayout(workspaceId: string, userId: string) {
  const [row] = await db.select({ layout: financeDashboard.layout }).from(financeDashboard).where(mine(workspaceId, userId));
  return toLayout(row?.layout ? JSON.parse(row.layout) : null);
}

/** `null` goes back to the default. */
export async function setDashboardLayout(workspaceId: string, userId: string, value: DashboardLayout | null) {
  if (!value) return void (await db.delete(financeDashboard).where(mine(workspaceId, userId)));
  const layout = JSON.stringify(value);
  await db
    .insert(financeDashboard)
    .values({ workspaceId, userId, layout })
    .onConflictDoUpdate({ target: [financeDashboard.workspaceId, financeDashboard.userId], set: { layout } });
}
