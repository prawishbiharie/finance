import { io } from "next/cache";
import { redirect } from "next/navigation";

import { ForgetWorkspace } from "@/components/forget-workspace";
import { NewWorkspaceForm } from "@/components/settings/new-workspace-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/session";
import { defaultWorkspaceName } from "@/lib/workspaces";
import { pendingInvite, workspacesOf } from "@/server/workspaces";

export const metadata = { title: "Set up" };

export default async function SetupPage() {
  const session = await requireSession();
  // Before any query: opening a database connection draws a random value.
  await io();
  if ((await workspacesOf(session.user.id)).length > 0) redirect("/dashboard");
  // Invited before signing up: offer that instead. Only for an address they have proven is theirs.
  const invite = session.user.emailVerified ? await pendingInvite(session.user.email) : undefined;
  if (invite) redirect(`/invite/${invite}`);

  return (
    <Card className="shadow-sm">
      <ForgetWorkspace />
      <CardHeader>
        <CardTitle className="text-xl">Welcome, {session.user.name.split(/\s+/)[0]}</CardTitle>
        <CardDescription>
          Two quick choices and you are ready. Setup also adds a Cash account and a starter set of income and
          expense categories; rename, archive or add to them any time.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <NewWorkspaceForm first name={defaultWorkspaceName(session.user.name).slice(0, 60)} />
      </CardContent>
    </Card>
  );
}
