import "server-only";

import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { today } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { allows, type Role } from "@/lib/workspaces";
import { getSettings } from "@/server/service/settings";
import { openWorkspace, workspacesOf } from "@/server/workspaces";

/**
 * Session, open workspace and its settings for a page; sends first-time users to setup, and someone
 * whose workspace is gone to the list of the others. Deduplicated per request.
 * Reads the clock, so everything after it renders at request time: pages calling it need a
 * loading state (`loading.tsx`) on every segment they share with a sibling route.
 */
export const requireFinance = cache(async () => {
  const session = await requireSession();
  // "Today" depends on the clock: never part of a prerender. Also before any query, as opening a
  // database connection draws a random value.
  await io();
  const workspace = await openWorkspace(session.user.id);
  const settings = workspace && (await getSettings(workspace.id));
  if (!settings) redirect((await workspacesOf(session.user.id)).length > 0 ? "/workspaces" : "/setup");
  return { workspaceId: workspace.id, role: workspace.role, user: session.user, settings, today: today(settings.timeZone) };
});

/** The same for a page that is only there to change something: it doesn't exist for a lower role. */
export async function requireRole(needed: Role) {
  const context = await requireFinance();
  if (!allows(context.role, needed)) notFound();
  return context;
}
