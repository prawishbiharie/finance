import { io } from "next/cache";
import Link from "next/link";

import { AcceptInviteButton } from "@/components/settings/members";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/session";
import type { MemberRole } from "@/lib/workspaces";
import { findInvite, workspacesOf } from "@/server/workspaces";

export const metadata = { title: "Invitation" };

const access: Record<MemberRole, string> = {
  viewer: "You can see everything in it and download it, but not change anything.",
  editor: "You can see everything in it, and add, change and delete transactions and the rest of the books.",
};

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const session = await requireSession();
  const { token } = await params;
  // Whether it has run out depends on the clock.
  await io();
  const [invite, others] = await Promise.all([findInvite(token, session.user.email), workspacesOf(session.user.id)]);

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">{invite ? `${invite.owner} invited you to ${invite.workspace}` : "This invitation can’t be used"}</CardTitle>
        <CardDescription>
          {invite
            ? `${access[invite.role]}${others.length > 0 ? " Your other workspaces stay as they are; switch between them in the menu." : ""}`
            : `It has expired, was withdrawn, or is for a different email address than ${session.user.email}.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {invite ? (
          <AcceptInviteButton token={token} />
        ) : (
          <Button variant="outline" render={<Link href="/dashboard" />}>
            Go to Finance
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
