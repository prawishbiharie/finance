"use client";

import { Copy, KeyRound, MoreHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormError, TextField } from "@/components/form/fields";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { goToWorkspace } from "@/components/workspace";
import { initials } from "@/lib/utils";
import { memberRoles, roles, type MemberRole, type Role } from "@/lib/workspaces";
import { acceptInvite, handOverWorkspace, invitePerson, leaveWorkspace, removeMember, setMemberRole } from "@/server/workspace-actions";

type Person = { name: string; email: string; image: string | null };
export type MemberRow = { id: string; email: string; name: string | null; image: string | null; role: MemberRole; url?: string; expired: boolean };

const roleItems = memberRoles.map((value) => ({ value, label: roles[value].label, description: roles[value].text }));

function useCopy() {
  const toast = useToast();
  return async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied");
  };
}

/** Everyone in the workspace, its owner first. Only the owner gets the menus. */
export function MembersCard({ workspace, owner, members, canManage }: { workspace: string; owner: Person; members: MemberRow[]; canManage: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>Everyone who can open this workspace. They see only this one, and sign in with an account of their own.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="-my-3 divide-y divide-border">
          <Row name={owner.name} email={owner.email} image={owner.image} role="owner" />
          {members.map((member) => (
            <Row key={member.id} {...member} status={member.name ? undefined : member.expired ? "Expired" : "Invited"}>
              {canManage && <MemberActions member={member} workspace={workspace} />}
            </Row>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Row({
  name,
  email,
  image,
  role,
  status,
  children,
}: {
  name: string | null;
  email: string;
  image: string | null;
  role: Role;
  /** Of an invitation nobody has taken yet. */
  status?: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-3 text-sm">
      <Avatar className="size-9 bg-muted text-xs text-muted-foreground">
        {image && <AvatarImage src={image} alt="" />}
        <AvatarFallback>{initials(name ?? email)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-medium">
          <span className="truncate">{name ?? email}</span>
          {status && <Badge variant="secondary">{status}</Badge>}
        </p>
        {name && <p className="truncate text-muted-foreground">{email}</p>}
      </div>
      <span className="shrink-0 text-muted-foreground">{roles[role].label}</span>
      {children}
    </li>
  );
}

function MemberActions({ member, workspace }: { member: MemberRow; workspace: string }) {
  const toast = useToast();
  const copy = useCopy();
  const [removing, setRemoving] = useState(false);
  const [handing, setHanding] = useState(false);
  const who = member.name ?? member.email;

  async function change(role: MemberRole) {
    const result = await setMemberRole(member.id, role);
    if (!result.ok) toast.error(result.error);
    else toast.success(`${who}: ${roles[role].label.toLowerCase()}`);
  }

  return (
    <>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" className="-mr-2 text-muted-foreground" aria-label={`Actions for ${who}`} />}>
          <MoreHorizontal className="size-4" />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuGroup>
            <MenuGroupLabel>Role</MenuGroupLabel>
            <MenuRadioGroup value={member.role} onValueChange={change}>
              {memberRoles.map((role) => (
                <MenuRadioItem key={role} value={role} closeOnClick>
                  {roles[role].label}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
          <MenuSeparator />
          {member.url && (
            <MenuItem onClick={() => copy(member.url!)}>
              <Copy className="size-4" /> Copy invitation link
            </MenuItem>
          )}
          {member.name && (
            <MenuItem onClick={() => setHanding(true)}>
              <KeyRound className="size-4" /> Make owner
            </MenuItem>
          )}
          <MenuItem onClick={() => setRemoving(true)} className="text-destructive">
            <Trash2 className="size-4" /> {member.name ? "Remove" : "Withdraw invitation"}
          </MenuItem>
        </MenuContent>
      </Menu>
      <ConfirmDialog
        open={handing}
        onOpenChange={setHanding}
        title={`Make ${who} the owner of ${workspace}?`}
        description={`From then on ${who} decides who is in it, changes its settings and can delete it. You stay in it and can edit. Only ${who} can make you the owner again.`}
        confirmLabel="Make owner"
        onConfirm={async () => {
          const result = await handOverWorkspace(member.id);
          if (result.ok) return void toast.success(`${who} is the owner now`);
          toast.error(result.error);
          return false;
        }}
      />
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={member.name ? `Remove ${member.name}?` : "Withdraw this invitation?"}
        description={member.name ? "They can’t open this workspace any more. What they recorded stays." : "The link stops working."}
        confirmLabel={member.name ? "Remove" : "Withdraw"}
        destructive
        onConfirm={async () => {
          const result = await removeMember(member.id);
          if (result.ok) return;
          toast.error(result.error);
          return false;
        }}
      />
    </>
  );
}

export function InviteCard({ links }: { links: (string | undefined)[] }) {
  const copy = useCopy();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("editor");
  const [link, setLink] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setPending(true);
    const result = await invitePerson({ email, role }).finally(() => setPending(false));
    if (!result.ok) return setError(result.error);
    setLink(result.data);
    setEmail("");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite someone</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={invite} noValidate className="flex flex-col gap-4">
          <TextField name="invite" label="Email" type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} />
          <ChoiceCards label="What they can do" items={roleItems} value={role} onValueChange={setRole} className="sm:grid-cols-2" />
          <FormError message={error} />
          <Button type="submit" disabled={pending || !email.trim()} className="w-full">
            {pending ? "Inviting…" : "Create invitation"}
          </Button>
        </form>
        {/* Gone again once the invitation is withdrawn or replaced. */}
        {link && links.includes(link) && (
          <div className="flex flex-col gap-2 rounded-md border border-border p-3 text-sm">
            <p>Send them this link. It works for 7 days, only for that address, and lets them create an account.</p>
            <p className="break-all text-muted-foreground">{link}</p>
            <Button size="sm" variant="outline" className="self-start" onClick={() => copy(link)}>
              <Copy className="size-4" /> Copy link
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** For someone who was invited: what they can do here, and the way out. */
export function LeaveCard({ workspace, role }: { workspace: string; role: MemberRole }) {
  const router = useRouter();
  const toast = useToast();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your access</CardTitle>
        <CardDescription>
          {roles[role].label}. {roles[role].text}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ConfirmDialog
          trigger={<Button variant="outline">Leave workspace</Button>}
          title={`Leave ${workspace}?`}
          description="What you recorded stays. You can only come back with a new invitation."
          confirmLabel="Leave"
          destructive
          onConfirm={async () => {
            const result = await leaveWorkspace();
            if (!result.ok) {
              toast.error(result.error);
              return false;
            }
            if (result.data) goToWorkspace(result.data);
            else router.replace("/setup");
          }}
        />
      </CardContent>
    </Card>
  );
}

export function AcceptInviteButton({ token }: { token: string }) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function accept() {
    setPending(true);
    const result = await acceptInvite(token);
    if (result.ok) return goToWorkspace(result.data);
    setPending(false);
    setError(result.error);
  }

  return (
    <div className="flex flex-col gap-3">
      <FormError message={error} />
      <Button onClick={accept} disabled={pending} className="self-start">
        {pending ? "Joining…" : "Accept invitation"}
      </Button>
    </div>
  );
}
