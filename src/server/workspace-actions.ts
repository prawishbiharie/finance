"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { z } from "zod";

import type { ActionResult } from "@/lib/action";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";
import { inviteSchema, newWorkspaceSchema, type InviteInput, type NewWorkspaceInput } from "@/lib/schemas";
import { memberRoles, newWorkspaceColor, type MemberRole } from "@/lib/workspaces";
import { asActor } from "@/server/audit";
import { createWorkspace } from "@/server/service";
import * as signUp from "@/server/sign-up";
import * as workspaces from "@/server/workspaces";

/*
 * Which workspaces there are and who is in them. The person comes from the session; what only an
 * owner may do asks for that role in the workspace that is open. An action that leads to another
 * workspace returns its id, and the page goes there (`goToWorkspace`).
 */

type Person = { id: string; email: string; name: string };
const { WorkspaceError } = workspaces;
const refreshing = { refresh: true };

/** `refresh` shows the change on the page you are on; not for what leads to another workspace. */
async function run<T>(handler: (person: Person) => Promise<T>, { refresh = false } = {}): Promise<ActionResult<T>> {
  type Result = ActionResult<T>;
  const session = await getSession();
  if (!session) return { ok: false, error: "You need to be signed in." } as Result;
  try {
    const data = await asActor(session.user, () => handler(session.user));
    if (refresh) revalidatePath("/", "layout");
    return (data === undefined ? { ok: true } : { ok: true, data }) as Result;
  } catch (error) {
    if (error instanceof WorkspaceError) return { ok: false, error: error.message } as Result;
    logger.error({ err: error }, "workspace action failed");
    return { ok: false, error: "Something went wrong. Try again." } as Result;
  }
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new WorkspaceError(parsed.error.issues[0]?.message ?? "Check the form and try again.");
  return parsed.data;
}

/** The first run. Someone who has a workspace already just goes there. */
export async function setupFinance(input: NewWorkspaceInput) {
  return run(async (person) => {
    const { name, baseCurrency, timeZone } = parse(newWorkspaceSchema, input);
    return createWorkspace(person.id, { name, baseCurrency, timeZone, color: newWorkspaceColor([]) }, { first: true });
  }, refreshing);
}

/** Makes another workspace. */
export async function addWorkspace(input: NewWorkspaceInput) {
  return run(async (person) => {
    const { start, copyFrom, ...data } = parse(newWorkspaceSchema, input);
    const { ok } = await rateLimit(`workspace:${person.id}`, { limit: 20, windowMs: 60 * 60_000 });
    if (!ok) throw new WorkspaceError("That is a lot of workspaces. Try again in an hour.");
    const theirs = await workspaces.workspacesOf(person.id);
    // Whoever can open a workspace can download it too, so also a copy of how it is set up.
    const source = start === "copy" ? theirs.find((workspace) => workspace.id === copyFrom) : undefined;
    if (start === "copy" && !source) throw new WorkspaceError(workspaces.NOT_AVAILABLE);
    const id = await createWorkspace(person.id, { ...data, color: newWorkspaceColor(theirs.map(({ color }) => color)) }, { start, copyFrom: source });
    await workspaces.rememberWorkspace(person.id, id);
    return id;
  });
}

/** Checks that you can open it, and starts your other devices there from now on. */
export async function switchWorkspace(id: string) {
  return run(async (person) => {
    if (!(await workspaces.workspacesOf(person.id)).some((workspace) => workspace.id === id)) throw new WorkspaceError(workspaces.NOT_AVAILABLE);
    await workspaces.rememberWorkspace(person.id, id);
  });
}

/** Deletes the open workspace; `name` is typed by hand to be sure it is this one. Returns where to go, if anywhere. */
export async function deleteWorkspace(name: string) {
  return run(async (person) => {
    const workspace = await workspaces.workspaceFor(person.id, "owner");
    if (String(name).trim() !== workspace.name) throw new WorkspaceError("Type the name of the workspace to delete it.");
    const next = await another(person.id, workspace.id);
    await workspaces.deleteWorkspace(workspace.id);
    return next;
  });
}

/** Leaves the open workspace. Returns where to go, if anywhere. */
export async function leaveWorkspace() {
  return run(async (person) => {
    const { id } = await workspaces.workspaceFor(person.id);
    const next = await another(person.id, id);
    await workspaces.leaveWorkspace(person.id, id);
    return next;
  });
}

const another = async (personId: string, lost: string) => (await workspaces.workspacesOf(personId)).find(({ id }) => id !== lost)?.id;

export async function invitePerson(input: InviteInput) {
  return run(async (person) => {
    const { email, role } = parse(inviteSchema, { ...input, email: String(input.email).trim() });
    const workspace = await workspaces.workspaceFor(person.id, "owner");
    // Each one sends a mail in this app's name.
    const { ok } = await rateLimit(`invite:${person.id}`, { limit: 10, windowMs: 60 * 60_000 });
    if (!ok) throw new WorkspaceError("That is a lot of invitations. Try again in an hour.");
    return workspaces.createInvite(workspace, person, email, role);
  }, refreshing);
}

export async function setMemberRole(id: string, role: MemberRole) {
  return run(async (person) => {
    if (!memberRoles.includes(role)) throw new WorkspaceError("Choose what they can do.");
    await workspaces.setMemberRole((await workspaces.workspaceFor(person.id, "owner")).id, String(id), role);
  }, refreshing);
}

export async function removeMember(id: string) {
  return run(async (person) => workspaces.removeMember((await workspaces.workspaceFor(person.id, "owner")).id, String(id)), refreshing);
}

/** Makes a member the owner of the open workspace. Whoever does it can still edit, and only the new owner can give it back. */
export async function handOverWorkspace(memberId: string) {
  return run(async (person) => workspaces.handOver((await workspaces.workspaceFor(person.id, "owner")).id, person, String(memberId)), refreshing);
}

/** For an address that isn't there in the open workspace: the other one of theirs that has it. */
export async function findElsewhere(address: string) {
  return run(async (person) => {
    const found = await workspaces.findElsewhere(person.id, String(address).slice(0, 2000));
    return found && { id: found.id, name: found.name, color: found.color, picture: found.picture };
  });
}

/** Joins the workspace of an invitation. Returns its id. */
export async function acceptInvite(token: string) {
  return run(async (person) => {
    const id = await workspaces.acceptInvite(person, String(token));
    await workspaces.rememberWorkspace(person.id, id);
    return id;
  });
}

/** Opens or closes sign-up for the whole app. */
export async function setSignUpOpen(open: boolean) {
  return run(async (person) => signUp.setSignUpOpen(person, open === true, await headers()), refreshing);
}
