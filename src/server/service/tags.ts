import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";
import type { z } from "zod";

import { financeTag } from "@/db/schema/ledger";
import type { tagSchema } from "@/lib/schemas";
import { change } from "@/server/audit";

import { FinanceError, isUniqueViolation } from "./core";

/** Creates a tag, or with `id` renames / recolours one. Returns its id. */
export async function saveTag(workspaceId: string, input: z.output<typeof tagSchema>, id?: string) {
  try {
    return await change(id ? "tag.edit" : "tag.add", async (tx) => {
      // "Holiday" and "holiday" would look like one tag in every list: names are unique ignoring case.
      const [clash] = await tx
        .select({ name: financeTag.name })
        .from(financeTag)
        .where(
          and(
            eq(financeTag.workspaceId, workspaceId),
            sql`lower(${financeTag.name}) = lower(${input.name})`,
            id ? ne(financeTag.id, id) : undefined,
          ),
        )
        .limit(1);
      if (clash) throw new FinanceError(`You already have a tag called “${clash.name}”.`);
      if (id) {
        const updated = await tx
          .update(financeTag)
          .set(input)
          .where(and(eq(financeTag.id, id), eq(financeTag.workspaceId, workspaceId)))
          .returning({ id: financeTag.id });
        if (updated.length === 0) throw new FinanceError("That tag does not exist.");
        return id;
      }
      const [created] = await tx.insert(financeTag).values({ workspaceId, ...input }).returning({ id: financeTag.id });
      return created.id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new FinanceError(`You already have a tag called “${input.name}”.`);
    throw error;
  }
}

/** Deletes a tag; the transactions keep everything else. */
export async function deleteTag(workspaceId: string, id: string) {
  await change("tag.delete", (tx) => tx.delete(financeTag).where(and(eq(financeTag.id, id), eq(financeTag.workspaceId, workspaceId))));
}
