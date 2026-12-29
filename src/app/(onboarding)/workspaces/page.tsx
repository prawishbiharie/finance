import { io } from "next/cache";
import { redirect } from "next/navigation";

import { WorkspaceChoices } from "@/components/settings/workspace-choices";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/session";
import { workspacesOf } from "@/server/workspaces";

export const metadata = { title: "Workspaces" };

/** For someone whose open workspace is gone: they pick another one, rather than silently getting other figures. */
export default async function WorkspacesPage() {
  const session = await requireSession();
  // Before any query: opening a database connection draws a random value.
  await io();
  const workspaces = await workspacesOf(session.user.id);
  if (workspaces.length === 0) redirect("/setup");

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Choose a workspace</CardTitle>
        <CardDescription>The one you had open was deleted, or you don’t have access to it any more.</CardDescription>
      </CardHeader>
      <CardContent>
        <WorkspaceChoices workspaces={workspaces} />
      </CardContent>
    </Card>
  );
}
