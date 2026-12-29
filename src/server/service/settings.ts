import "server-only";

import { eq } from "drizzle-orm";
import type { z } from "zod";

import { db } from "@/db";
import { financeAccount, financeWorkspace, user } from "@/db/schema";
import { accountKinds, startAccounts } from "@/lib/accounts";
import type { workspaceSchema } from "@/lib/schemas";
import type { WorkspaceColor, WorkspaceStart } from "@/lib/workspaces";
import { change } from "@/server/audit";
import { mergeParts, setupOf } from "@/server/setup-parts";

// Without its picture, which is read only to show it: every page asks for the settings.
const { id, ownerId, name, baseCurrency, timeZone, color, createdAt, updatedAt } = financeWorkspace;
const settingsColumns = { id, ownerId, name, baseCurrency, timeZone, color, createdAt, updatedAt };

/** The workspace itself: its name, base currency and time zone. */
export async function getSettings(workspaceId: string) {
  const [settings] = await db.select(settingsColumns).from(financeWorkspace).where(eq(financeWorkspace.id, workspaceId));
  return settings;
}

type NewWorkspace = { name: string; baseCurrency: string; timeZone: string; color?: WorkspaceColor };

/**
 * Makes a workspace and returns its id. It starts with the accounts and categories of `start`; a
 * copy takes those, the payees, tags and rules from `copyFrom`, a workspace the person can open.
 * With `first`, only for someone who owns none yet: setting up twice gives the one that is there.
 */
export async function createWorkspace(
  ownerId: string,
  input: NewWorkspace,
  { first = false, start = "personal", copyFrom }: { first?: boolean; start?: WorkspaceStart; copyFrom?: { id: string; baseCurrency: string } } = {},
) {
  return change("settings.setup", async (tx) => {
    if (first) {
      // One at a time per person, so a double click can't make two.
      await tx.select({ id: user.id }).from(user).where(eq(user.id, ownerId)).for("update");
      const [existing] = await tx.select({ id: financeWorkspace.id }).from(financeWorkspace).where(eq(financeWorkspace.ownerId, ownerId)).limit(1);
      if (existing) return existing.id;
    }
    const [{ workspaceId }] = await tx.insert(financeWorkspace).values({ ownerId, ...input }).returning({ workspaceId: financeWorkspace.id });
    await tx.insert(financeAccount).values(
      startAccounts[start].map((account) => ({
        workspaceId,
        name: account.name,
        kind: account.kind,
        type: accountKinds[account.kind].type,
        currency: accountKinds[account.kind].group === "money" ? input.baseCurrency : null,
        system: account.system ?? false,
        icon: account.icon ?? null,
        color: account.color ?? null,
      })),
    );
    if (start === "copy" && copyFrom) {
      await mergeParts(tx, { id: workspaceId, baseCurrency: input.baseCurrency }, await setupOf(tx, copyFrom), ["categories", "payees", "tags", "rules"]);
    }
    return workspaceId;
  });
}

/** Without a `picture` it keeps the one it has; an empty one takes it away. */
export async function updateWorkspace(workspaceId: string, { picture, ...input }: z.output<typeof workspaceSchema>) {
  const look = picture === undefined ? {} : { picture: picture || null };
  await change("settings.edit", (tx) => tx.update(financeWorkspace).set({ ...input, ...look }).where(eq(financeWorkspace.id, workspaceId)));
}
