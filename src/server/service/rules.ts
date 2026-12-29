import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";
import type { z } from "zod";

import { financeRule, financeTag } from "@/db/schema/ledger";
import { fromUnits } from "@/lib/money";
import type { ruleOrderSchema, ruleSchema } from "@/lib/schemas";
import { change } from "@/server/audit";

import { FinanceError, loadAccount, type Tx, units } from "./core";
import { getSettings } from "./settings";

type RuleValues = Pick<typeof financeRule.$inferSelect, "match" | "type" | "amountOver" | "categoryId" | "tagId" | "payee">;

export async function refuseSameRule(tx: Tx, workspaceId: string, values: RuleValues, id?: string) {
  const [same] = await tx
    .select({ id: financeRule.id })
    .from(financeRule)
    .where(
      and(
        eq(financeRule.workspaceId, workspaceId),
        sql`lower(${financeRule.match}) = lower(${values.match})`,
        eq(financeRule.type, values.type),
        sql`${financeRule.amountOver} is not distinct from ${values.amountOver}::numeric`,
        sql`${financeRule.categoryId} is not distinct from ${values.categoryId}`,
        sql`${financeRule.tagId} is not distinct from ${values.tagId}`,
        sql`${financeRule.payee} is not distinct from ${values.payee}`,
        id ? ne(financeRule.id, id) : undefined,
      ),
    )
    .limit(1);
  if (same) throw new FinanceError("You already have this exact rule.");
}

/** Creates a rule, or with `id` changes one. */
export async function saveRule(workspaceId: string, input: z.output<typeof ruleSchema>, id?: string) {
  // Read before the transaction opens: inside one, a second connection would be needed.
  const base = (await getSettings(workspaceId))?.baseCurrency;
  return change(id ? "rule.edit" : "rule.add", async (tx) => {
    if (input.categoryId) {
      const category = await loadAccount(tx, workspaceId, input.categoryId);
      if (category.kind !== input.type) throw new FinanceError(`Choose an ${input.type} category.`);
    }
    if (input.tagId) {
      const [tag] = await tx
        .select({ id: financeTag.id })
        .from(financeTag)
        .where(and(eq(financeTag.id, input.tagId), eq(financeTag.workspaceId, workspaceId)));
      if (!tag) throw new FinanceError("That tag does not exist.");
    }
    const values = {
      match: input.match,
      type: input.type,
      amountOver: input.amountOver ? fromUnits(units(input.amountOver, base)!) : null,
      categoryId: input.categoryId || null,
      tagId: input.tagId || null,
      payee: input.payee || null,
    };
    await refuseSameRule(tx, workspaceId, values, id);
    if (id) {
      const updated = await tx
        .update(financeRule)
        .set(values)
        .where(and(eq(financeRule.id, id), eq(financeRule.workspaceId, workspaceId)))
        .returning({ id: financeRule.id });
      if (updated.length === 0) throw new FinanceError("That rule does not exist.");
      return;
    }
    // New rules go last, so they have the final say.
    const [last] = await tx
      .select({ position: sql<number>`coalesce(max(${financeRule.position}), 0)::int` })
      .from(financeRule)
      .where(eq(financeRule.workspaceId, workspaceId));
    await tx.insert(financeRule).values({ workspaceId, ...values, position: last.position + 1 });
  });
}

export async function deleteRule(workspaceId: string, id: string) {
  await change("rule.delete", (tx) => tx.delete(financeRule).where(and(eq(financeRule.id, id), eq(financeRule.workspaceId, workspaceId))));
}

/** Turns a rule on or off. */
export async function setRuleEnabled(workspaceId: string, id: string, enabled: boolean) {
  const updated = await change(enabled ? "rule.on" : "rule.off", (tx) =>
    tx
      .update(financeRule)
      .set({ enabled })
      .where(and(eq(financeRule.id, id), eq(financeRule.workspaceId, workspaceId)))
      .returning({ id: financeRule.id }),
  );
  if (updated.length === 0) throw new FinanceError("That rule does not exist.");
}

export async function orderRules(workspaceId: string, { ids }: z.output<typeof ruleOrderSchema>) {
  await change("rule.order", async (tx) => {
    for (const [position, id] of ids.entries()) {
      await tx
        .update(financeRule)
        .set({ position: position + 1 })
        .where(and(eq(financeRule.id, id), eq(financeRule.workspaceId, workspaceId)));
    }
  });
}
