import "server-only";

import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";

import { db } from "@/db";
import {
  financeAccount,
  financeAuditEvent,
  financeEntry,
  financeGoal,
  financeMember,
  financePayee,
  financeRecurring,
  financeRule,
  financeTag,
  financeWorkspace,
  user,
} from "@/db/schema";
import { invitePath } from "@/config/routes";
import { env } from "@/env";
import { allows, roles, WORKSPACE_COOKIE, type MemberRole, type Role, type WorkspaceLink } from "@/lib/workspaces";
import { change, derived, nameChange } from "@/server/audit";
import { filePrefix } from "@/server/files";
import { enqueue } from "@/server/jobs";
import { bucket, storageEnabled } from "@/server/s3";

/*
 * Who can open which workspace. Everything that reads or writes the books starts here: pages with
 * `requireFinance()`, Server Actions with their `run()`, route handlers with `openFor()`. What
 * comes after them gets a workspace's id and never looks at who is asking.
 */

export class WorkspaceError extends Error {}

const INVITE_DAYS = 7;
const newToken = () => randomBytes(24).toString("base64url");

type Person = { id: string; email: string; name: string };

/** Every workspace someone can open: their own first, then the ones they joined, oldest first. */
export const workspacesOf = cache(async (personId: string): Promise<WorkspaceLink[]> => {
  const { id, name, baseCurrency, color, updatedAt } = financeWorkspace;
  const columns = { id, name, baseCurrency, color, updatedAt, pictured: sql<boolean>`${financeWorkspace.picture} is not null` };
  const [own, joined] = await Promise.all([
    db.select(columns).from(financeWorkspace).where(eq(financeWorkspace.ownerId, personId)).orderBy(asc(financeWorkspace.createdAt), asc(id)),
    db
      .select({ ...columns, role: financeMember.role })
      .from(financeMember)
      .innerJoin(financeWorkspace, eq(id, financeMember.workspaceId))
      .where(eq(financeMember.memberId, personId))
      .orderBy(asc(financeMember.createdAt), asc(financeMember.id)),
  ]);
  return [...own.map((row) => ({ ...row, role: "owner" as const })), ...joined].map(({ updatedAt, pictured, ...workspace }) => ({
    ...workspace,
    // With a version, so a new picture has a new address and the browser can keep the old one.
    picture: pictured ? `/api/workspaces/picture?workspace=${workspace.id}&v=${updatedAt.getTime()}` : undefined,
  }));
});

/** A workspace's picture, as a data URL. */
export async function workspacePicture(id: string) {
  const [row] = await db.select({ picture: financeWorkspace.picture }).from(financeWorkspace).where(eq(financeWorkspace.id, id));
  return row?.picture ?? undefined;
}

/**
 * The workspace this browser has open. Without a choice yet, the one the person opened last.
 * Undefined when they have none, and also when the one that was open isn't theirs (any more):
 * showing another one instead would put its figures under the wrong name.
 */
export const openWorkspace = cache(async (personId: string): Promise<WorkspaceLink | undefined> => {
  const [list, store] = await Promise.all([workspacesOf(personId), cookies()]);
  const chosen = store.get(WORKSPACE_COOKIE)?.value;
  if (chosen) return list.find(({ id }) => id === chosen);
  const [row] = await db.select({ last: user.lastWorkspaceId }).from(user).where(eq(user.id, personId));
  return list.find(({ id }) => id === row?.last) ?? list[0];
});

export const NOT_AVAILABLE = "This workspace is not available to you any more. Reload the page.";
/** Why someone can't do something, for the message they get. */
export const refusal = (needed: Role) =>
  needed === "owner" ? "Only the owner of this workspace can do that." : "You can view this workspace, but not change it.";

/** The open workspace, if the person may do what takes `needed`. Throws what to tell them if not. */
export async function workspaceFor(personId: string, needed: Role = "viewer") {
  const workspace = await openWorkspace(personId);
  if (!workspace) throw new WorkspaceError(NOT_AVAILABLE);
  if (!allows(workspace.role, needed)) throw new WorkspaceError(refusal(needed));
  return workspace;
}

/** Where they start on a device that has not chosen one yet. */
export async function rememberWorkspace(personId: string, id: string) {
  await db.update(user).set({ lastWorkspaceId: id }).where(eq(user.id, personId));
}

/** Removes a workspace with everything in it, for good. */
export async function deleteWorkspace(id: string) {
  // Its audit log goes with it, so there is nowhere to log this.
  await db.delete(financeWorkspace).where(eq(financeWorkspace.id, id));
  await deleteFilesOf([id]);
}

/** The rows go with the workspace; what they had in storage has to be asked for. */
export async function deleteFilesOf(ids: string[]) {
  if (!storageEnabled) return;
  for (const id of ids) await enqueue("delete-prefix", { bucket, prefix: filePrefix(id) });
}

/** An open invitation for this address, if any. Only trust it for a verified address. */
export async function pendingInvite(email: string) {
  const [invite] = await db
    .select({ token: financeMember.token })
    .from(financeMember)
    .where(and(eq(financeMember.email, email.toLowerCase()), isNull(financeMember.memberId), gt(financeMember.expiresAt, new Date())));
  return invite?.token;
}

/** The owner and everyone invited, for the Members page. Only the owner gets the links. */
export async function membersOf({ id, role }: Pick<WorkspaceLink, "id" | "name" | "role">) {
  const person = { name: user.name, email: user.email, image: user.image };
  const [[owner], members] = await Promise.all([
    db.select({ id: user.id, ...person }).from(financeWorkspace).innerJoin(user, eq(user.id, financeWorkspace.ownerId)).where(eq(financeWorkspace.id, id)),
    db
      .select({
        id: financeMember.id,
        memberId: financeMember.memberId,
        email: financeMember.email,
        role: financeMember.role,
        token: financeMember.token,
        expiresAt: financeMember.expiresAt,
        name: user.name,
        image: user.image,
      })
      .from(financeMember)
      .leftJoin(user, eq(user.id, financeMember.memberId))
      .where(eq(financeMember.workspaceId, id))
      .orderBy(asc(financeMember.createdAt)),
  ]);
  const now = Date.now();
  return {
    owner,
    members: members
      .filter((member) => member.memberId || role === "owner")
      .map(({ token, expiresAt, ...member }) => {
        const expired = !member.memberId && expiresAt.getTime() < now;
        return { ...member, expired, url: role !== "owner" || member.memberId || expired ? undefined : inviteUrl(token) };
      }),
  };
}

export const inviteUrl = (token: string) => `${env.NEXT_PUBLIC_APP_URL}${invitePath(token)}`;

/** Invites an address (again, with a new link, if it was invited before). Returns the link. */
export async function createInvite(workspace: Pick<WorkspaceLink, "id" | "name">, owner: Person, email: string, role: MemberRole) {
  const address = email.toLowerCase();
  if (address === owner.email.toLowerCase()) throw new WorkspaceError("That is your own address.");

  const token = newToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  const [existing] = await db
    .select({ memberId: financeMember.memberId })
    .from(financeMember)
    .where(and(eq(financeMember.workspaceId, workspace.id), eq(financeMember.email, address)));
  if (existing?.memberId) throw new WorkspaceError("They already have access.");
  await change("member.invite", (tx) =>
    tx
      .insert(financeMember)
      .values({ workspaceId: workspace.id, email: address, role, token, expiresAt })
      .onConflictDoUpdate({ target: [financeMember.workspaceId, financeMember.email], set: { role, token, expiresAt } }),
  );

  const url = inviteUrl(token);
  // Not awaited, like the other mails: the link is also shown to copy.
  void enqueue("email", {
    to: address,
    subject: `${owner.name} invited you to ${workspace.name}`,
    text: `${owner.name} invited you to the workspace “${workspace.name}” in Finance (${roles[role].label.toLowerCase()}).\n\nOpen this link, then sign in or create an account with this email address: ${url}\n\nThe link works for ${INVITE_DAYS} days.`,
  });
  return url;
}

const oneMember = (workspaceId: string, id: string) => and(eq(financeMember.id, id), eq(financeMember.workspaceId, workspaceId));

/** Changes what a member, or whoever takes the invitation, can do. Counts from their next request. */
export async function setMemberRole(workspaceId: string, id: string, role: MemberRole) {
  await change("member.role", (tx) => tx.update(financeMember).set({ role }).where(oneMember(workspaceId, id)));
}

/** Removes a member or withdraws an invitation. Their access ends with their next request. */
export async function removeMember(workspaceId: string, id: string) {
  await change("member.remove", (tx) => tx.delete(financeMember).where(oneMember(workspaceId, id)));
}

/**
 * Makes a member the owner, at once. The one who was stays on as a member who can edit. The books
 * themselves don't change: they belong to the workspace.
 */
export async function handOver(workspaceId: string, owner: Person, id: string) {
  await change("member.owner", async (tx) => {
    // Held until this is done, so two at a time can't both give it away.
    const [held] = await tx
      .select({ id: financeWorkspace.id })
      .from(financeWorkspace)
      .where(and(eq(financeWorkspace.id, workspaceId), eq(financeWorkspace.ownerId, owner.id)))
      .for("update");
    if (!held) throw new WorkspaceError(refusal("owner"));
    const [member] = await tx.select({ personId: financeMember.memberId }).from(financeMember).where(and(oneMember(workspaceId, id), isNotNull(financeMember.memberId))).for("update");
    if (!member?.personId) throw new WorkspaceError("They are not in this workspace any more.");
    const [{ name }] = await tx.select({ name: user.name }).from(user).where(eq(user.id, member.personId));
    await nameChange(tx, "member.owner", { what: name });
    // The owner has no row among the members, so the two trade places.
    await derived(tx, async () => {
      await tx.delete(financeMember).where(oneMember(workspaceId, id));
      await tx.update(financeWorkspace).set({ ownerId: member.personId! }).where(eq(financeWorkspace.id, workspaceId));
      const place = { memberId: owner.id, role: "editor" as const, token: newToken(), expiresAt: new Date() };
      await tx
        .insert(financeMember)
        .values({ workspaceId, email: owner.email.toLowerCase(), ...place })
        // An invitation still open for the address they have now.
        .onConflictDoUpdate({ target: [financeMember.workspaceId, financeMember.email], set: place });
    });
  });
}

/** Which of these workspaces have anyone in them besides the owner. */
export async function sharedOf(ids: string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await db
    .selectDistinct({ id: financeMember.workspaceId })
    .from(financeMember)
    .where(and(inArray(financeMember.workspaceId, ids), isNotNull(financeMember.memberId)));
  return new Set(rows.map((row) => row.id));
}

/** Leaves one workspace, or every one they joined. */
export async function leaveWorkspace(personId: string, workspaceId?: string) {
  await change("member.leave", (tx) =>
    tx.delete(financeMember).where(and(eq(financeMember.memberId, personId), workspaceId ? eq(financeMember.workspaceId, workspaceId) : undefined)),
  );
}

/** The invitation behind a link, if it can still be accepted. */
export async function openInvite(token: string) {
  const [invite] = await db
    .select({
      id: financeMember.id,
      workspaceId: financeMember.workspaceId,
      workspace: financeWorkspace.name,
      owner: user.name,
      ownerId: user.id,
      email: financeMember.email,
      role: financeMember.role,
    })
    .from(financeMember)
    .innerJoin(financeWorkspace, eq(financeWorkspace.id, financeMember.workspaceId))
    .innerJoin(user, eq(user.id, financeWorkspace.ownerId))
    .where(and(eq(financeMember.token, token), isNull(financeMember.memberId), gt(financeMember.expiresAt, new Date())));
  return invite;
}

/** The same, if it is also meant for this address. */
export async function findInvite(token: string, email: string) {
  const invite = await openInvite(token);
  return invite?.email === email.toLowerCase() ? invite : undefined;
}

/** Joins the workspace the invitation is for. Returns its id. */
export async function acceptInvite(person: Person, token: string) {
  const invite = await findInvite(token, person.email);
  if (!invite) throw new WorkspaceError("This invitation has expired or is for another address.");
  // Someone whose own address changed since they were invited to it.
  if ((await workspacesOf(person.id)).some(({ id }) => id === invite.workspaceId)) throw new WorkspaceError("You are in this workspace already.");
  await change("member.join", (tx) =>
    tx
      .update(financeMember)
      .set({ memberId: person.id })
      .where(and(eq(financeMember.id, invite.id), isNull(financeMember.memberId))),
  );
  return invite.workspaceId;
}

/** What a page's address can point at by id, by the first part of that address. */
const pages = {
  accounts: financeAccount,
  goals: financeGoal,
  recurring: financeRecurring,
  rules: financeRule,
  tags: financeTag,
  transactions: financeEntry,
} as const;

/**
 * The other workspace of theirs that has what an address (`/goals/…`) points at, for a page that
 * isn't there in the open one. Undefined when none has, or when they can't open it.
 */
export async function findElsewhere(personId: string, address: string) {
  const [open, list] = await Promise.all([openWorkspace(personId), workspacesOf(personId)]);
  const others = list.filter(({ id }) => id !== open?.id);
  if (others.length === 0 || !URL.canParse(address, "http://app")) return undefined;
  const { pathname, searchParams } = new URL(address, "http://app");
  const [, section, id = ""] = pathname.split("/");
  const ids = others.map((workspace) => workspace.id);

  const holding = async () => {
    if (Object.hasOwn(pages, section)) {
      const table = pages[section as keyof typeof pages] as typeof financeAccount;
      return db.select({ id: table.workspaceId }).from(table).where(and(eq(table.id, id), inArray(table.workspaceId, ids)));
    }
    if (section === "audit-log" && /^\d{1,15}$/.test(id)) {
      return db.select({ id: financeAuditEvent.workspaceId }).from(financeAuditEvent).where(and(eq(financeAuditEvent.id, Number(id)), inArray(financeAuditEvent.workspaceId, ids)));
    }
    const name = section === "payees" && searchParams.get("name");
    if (!name) return [];
    const [kept, used] = await Promise.all([
      db.select({ id: financePayee.workspaceId }).from(financePayee).where(and(sql`lower(${financePayee.name}) = lower(${name})`, inArray(financePayee.workspaceId, ids))),
      db.selectDistinct({ id: financeEntry.workspaceId }).from(financeEntry).where(and(sql`lower(${financeEntry.counterparty}) = lower(${name})`, inArray(financeEntry.workspaceId, ids))),
    ]);
    return [...kept, ...used];
  };
  const found = new Set((await holding()).map((row) => row.id));
  return others.find((workspace) => found.has(workspace.id));
}
