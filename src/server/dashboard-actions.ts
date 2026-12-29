"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/action";
import { toLayout, type DashboardLayout } from "@/lib/dashboard";
import { getSession } from "@/lib/session";
import { setDashboardLayout } from "@/server/dashboard";
import { NOT_AVAILABLE, openWorkspace } from "@/server/workspaces";

/** Saves the user's arrangement; `null` goes back to the default. */
export async function saveDashboardLayout(layout: DashboardLayout | null): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "You need to be signed in." };
  const workspace = await openWorkspace(session.user.id);
  if (!workspace) return { ok: false, error: NOT_AVAILABLE };
  // Cleaned before it is stored: the input is whatever the request says.
  await setDashboardLayout(workspace.id, session.user.id, layout && toLayout(layout));
  revalidatePath("/dashboard");
  return { ok: true };
}
