import { InviteCard, LeaveCard, MembersCard } from "@/components/settings/members";
import { requireFinance } from "@/server/queries";
import { membersOf } from "@/server/workspaces";

export const metadata = { title: "Members" };

/** Who can open the workspace. The owner decides; the others can look, and leave. */
export default async function MembersPage() {
  const { workspaceId: id, role, settings } = await requireFinance();
  const { owner, members } = await membersOf({ id, role, name: settings.name });

  return (
    <>
      <MembersCard workspace={settings.name} owner={owner} members={members} canManage={role === "owner"} />
      {role === "owner" ? <InviteCard links={members.map((member) => member.url)} /> : <LeaveCard workspace={settings.name} role={role} />}
    </>
  );
}
