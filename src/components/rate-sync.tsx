import { io } from "next/cache";
import { after } from "next/server";

import { getCurrentSession } from "@/lib/session";
import { syncRatesQuietly } from "@/server/rate-sync";
import { openWorkspace } from "@/server/workspaces";

/** Keeps exchange rates current: after a page is sent, fetches any that are missing. Shows nothing. */
export async function RateSync() {
  const session = await getCurrentSession();
  if (!session) return null;
  // Once per real request, never while prerendering. Before the query: opening a database
  // connection draws a random value, which a prerender refuses.
  await io();
  const workspace = await openWorkspace(session.user.id);
  if (workspace) after(() => syncRatesQuietly(workspace.id));
  return null;
}
