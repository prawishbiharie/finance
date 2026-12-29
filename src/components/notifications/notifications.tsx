import { cacheLife } from "next/cache";
import { cache } from "react";

import { today } from "@/lib/dates";
import { getCurrentSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import { loadNotices } from "@/server/notifications";
import { getSettings } from "@/server/service";
import { openWorkspace, workspacesOf } from "@/server/workspaces";

/**
 * The shared list of notifications for the sidebar: of the open workspace, or another one of theirs. A private cache like the session (see
 * lib/session.ts), so it rides along in the App Shell; every change to the books refreshes the
 * router (`revalidatePath("/", "layout")`), which drops it.
 */
async function loadShown(workspaceId?: string) {
  "use cache: private";
  cacheLife("minutes");
  const session = await getCurrentSession();
  const workspace = session && (workspaceId ? (await workspacesOf(session.user.id)).find(({ id }) => id === workspaceId) : await openWorkspace(session.user.id));
  const settings = workspace && (await getSettings(workspace.id));
  if (!settings) return null;
  return (await loadNotices(workspace.id, session.user.id, today(settings.timeZone), await getFormat())).shown;
}

/** The number itself, as an orange pill. */
const pill = "ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums";

/** How many need action, on the sidebar's Notifications link; a dot when the sidebar is folded. */
export async function NoticeCount() {
  const count = (await loadShown())?.filter((n) => n.group === "now").length;
  if (!count) return null;
  return (
    <span className={cn(pill, "collapsed:absolute collapsed:right-1.5 collapsed:top-1.5 collapsed:size-2 collapsed:min-w-0 collapsed:overflow-hidden collapsed:p-0 collapsed:text-transparent")}>
      {count}
      <span className="sr-only"> to act on</span>
    </span>
  );
}

/** On the phone's menu button, which hides the sidebar and its count. */
export async function NoticeDot() {
  if (!(await loadShown())?.some((n) => n.group === "now")) return null;
  return (
    <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-canvas">
      <span className="sr-only">Something needs action</span>
    </span>
  );
}

/** How many need action in a workspace that isn't open. Once per request: the menu is on the page three times. */
const waitingIn = cache(async (workspaceId: string) => (await loadShown(workspaceId))?.filter((n) => n.group === "now").length ?? 0);

/** Beside another workspace in the menu. */
export async function WaitingCount({ workspaceId }: { workspaceId: string }) {
  const count = await waitingIn(workspaceId);
  if (!count) return null;
  return (
    <span className={pill}>
      {count}
      <span className="sr-only"> to act on</span>
    </span>
  );
}

/** On the open workspace's mark: something waits in one of the others. */
export async function WaitingDot({ workspaceIds }: { workspaceIds: string[] }) {
  if (!(await Promise.all(workspaceIds.map(waitingIn))).some((count) => count > 0)) return null;
  return (
    <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-primary ring-2 ring-canvas">
      <span className="sr-only">Something needs action in another workspace</span>
    </span>
  );
}
