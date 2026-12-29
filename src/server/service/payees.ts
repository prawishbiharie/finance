import "server-only";

import { type AnyColumn, and, desc, eq, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";

import { financeDocument, financeEntry, financePayee, financeRecurring, financeRule } from "@/db/schema/ledger";
import { otherNames, sameName } from "@/lib/payees";
import type { payeeDetailsSchema, payeeSchema, renamePayeeSchema } from "@/lib/schemas";
import { change, derived, nameChange, type Tx } from "@/server/audit";

import { FinanceError, loadAccount } from "./core";

/** Names differing only in capitals are the same payee. */
const payeeNamed = (workspaceId: string, name: string) =>
  and(eq(financePayee.workspaceId, workspaceId), sql`lower(${financePayee.name}) = lower(${name})`);

/** Whether one of a payee's other names is this one. */
export const alsoCalled = (name: string) => sql`exists (select 1 from unnest(${financePayee.aliases}) as also where lower(also) = lower(${name}))`;

/**
 * The payee this name is for: the one called so, the one also called so, or one only transactions
 * name. `exceptEntryId` leaves out the transaction being edited.
 */
async function findPayee(tx: Tx, workspaceId: string, name: string, exceptEntryId?: string) {
  const [kept] = await tx
    .select({ name: financePayee.name })
    .from(financePayee)
    .where(and(eq(financePayee.workspaceId, workspaceId), or(payeeNamed(workspaceId, name), alsoCalled(name))))
    .orderBy(desc(sql`lower(${financePayee.name}) = lower(${name})`), financePayee.createdAt)
    .limit(1);
  if (kept) return { name: kept.name, also: !sameName(kept.name, name) };
  const [used] = await tx
    .select({ name: financeEntry.counterparty })
    .from(financeEntry)
    .where(
      and(
        eq(financeEntry.workspaceId, workspaceId),
        sql`lower(${financeEntry.counterparty}) = lower(${name})`,
        exceptEntryId ? ne(financeEntry.id, exceptEntryId) : undefined,
      ),
    )
    .orderBy(desc(financeEntry.date))
    .limit(1);
  return used?.name ? { name: used.name, also: false } : undefined;
}

/** A payee's name as it is written here, so "albert heijn", or what the bank calls it, isn't a second one. */
export async function knownPayee(tx: Tx, workspaceId: string, name = "", exceptEntryId?: string) {
  return name && ((await findPayee(tx, workspaceId, name, exceptEntryId))?.name ?? name);
}

/** A payee's other names can't be another payee's: whose would a transaction with that name be? */
async function checkAliases(tx: Tx, workspaceId: string, name: string, aliases: string[]) {
  for (const alias of aliases) {
    const other = await findPayee(tx, workspaceId, alias);
    if (!other || sameName(other.name, name)) continue;
    throw new FinanceError(
      other.also ? `${alias} is already another name of ${other.name}.` : `You already have a payee called ${other.name}. Rename it to ${name} to merge the two.`,
    );
  }
}

/** The other names a payee from elsewhere can have here, or null when it is another name of someone here itself. */
export async function namesHere(tx: Tx, workspaceId: string, { name, aliases }: { name: string; aliases: string[] }) {
  if ((await findPayee(tx, workspaceId, name))?.also) return null;
  const free: string[] = [];
  for (const alias of aliases) {
    const other = await findPayee(tx, workspaceId, alias);
    if (!other || sameName(other.name, name)) free.push(alias);
  }
  return free;
}

/** Adds a payee ahead of its first transaction. */
export async function addPayee(workspaceId: string, input: z.output<typeof payeeDetailsSchema>) {
  const { name } = input;
  await change("payee.add", async (tx) => {
    const taken = await findPayee(tx, workspaceId, name);
    if (taken) throw new FinanceError(taken.also ? `${name} is another name of ${taken.name}.` : `You already have a payee called ${taken.name}.`);
    await tx.insert(financePayee).values({ workspaceId, name, ...(await payeeValues(tx, workspaceId, input)) }).onConflictDoNothing();
  });
}

/** Keeps what is known about a payee, whether or not it was added by hand. */
export async function savePayee(workspaceId: string, input: z.output<typeof payeeDetailsSchema>) {
  await change("payee.edit", async (tx) => {
    const [existing] = await tx.select().from(financePayee).where(payeeNamed(workspaceId, input.name)).for("update");
    const details = await payeeValues(tx, workspaceId, input, existing);
    if (existing) await tx.update(financePayee).set(details).where(eq(financePayee.id, existing.id));
    else await tx.insert(financePayee).values({ workspaceId, name: input.name, ...details });
  });
}

/** The columns behind the details form, with its category and account checked. */
async function payeeValues(
  tx: Tx,
  workspaceId: string,
  input: z.output<typeof payeeDetailsSchema>,
  existing?: Pick<typeof financePayee.$inferSelect, "categoryId" | "accountId" | "picture" | "aliases">,
) {
  const aliases = otherNames(input.aliases, input.name);
  await checkAliases(tx, workspaceId, input.name, aliases.filter((alias) => !existing?.aliases.some((had) => sameName(had, alias))));
  const category = input.categoryId ? await loadAccount(tx, workspaceId, input.categoryId, { keep: [existing?.categoryId] }) : null;
  if (category && category.kind !== "expense" && category.kind !== "income") throw new FinanceError("Choose a category.");
  const account = input.accountId ? await loadAccount(tx, workspaceId, input.accountId, { keep: [existing?.accountId] }) : null;
  if (account && !account.currency) throw new FinanceError("Choose a bank, cash, card or loan account.");
  return {
    kind: input.kind || null,
    categoryId: category?.id ?? null,
    accountId: account?.id ?? null,
    aliases,
    contact: input.contact || null,
    website: input.website || null,
    bank: input.bank || null,
    accountNumber: input.accountNumber || null,
    notes: input.notes || null,
    // Left out keeps what there is; empty takes it away.
    picture: input.picture === undefined ? (existing?.picture ?? null) : input.picture || null,
  };
}

/** Removes a payee added by hand. Transactions keep the name they were given. */
export async function deletePayee(workspaceId: string, { name }: z.output<typeof payeeSchema>) {
  await change("payee.delete", (tx) => tx.delete(financePayee).where(payeeNamed(workspaceId, name)));
}

/**
 * Renames a payee everywhere it is used: transactions, open bills and invoices, recurring items
 * and the name rules give. Renaming onto an existing payee merges the two, under the new spelling.
 * The old name still finds it. Returns how many transactions changed.
 */
export async function renamePayee(workspaceId: string, { from, to }: z.output<typeof renamePayeeSchema>) {
  if (from === to) return 0;
  return change("payee.rename", async (tx) => {
    await nameChange(tx, "payee.rename", { what: `${from} → ${to}` });
    const owner = await findPayee(tx, workspaceId, to);
    if (owner?.also && !sameName(owner.name, from)) {
      throw new FinanceError(`${to} is another name of ${owner.name}. Rename it to ${owner.name} to merge the two.`);
    }
    const either = (column: AnyColumn) => sql`lower(${column}) in (lower(${from}), lower(${to}))`;
    const entries = await tx
      .update(financeEntry)
      .set({ counterparty: to })
      .where(and(eq(financeEntry.workspaceId, workspaceId), either(financeEntry.counterparty), ne(financeEntry.counterparty, to)))
      .returning({ id: financeEntry.id });
    await tx
      .update(financeDocument)
      .set({ counterparty: to })
      .where(and(eq(financeDocument.workspaceId, workspaceId), either(financeDocument.counterparty)));
    // The log counts the transactions; the rest follows from it.
    await derived(tx, async () => {
      await tx
        .update(financeRecurring)
        .set({ name: to })
        .where(and(eq(financeRecurring.workspaceId, workspaceId), either(financeRecurring.name)));
      // What a rule looks for stays: that is the name as the bank writes it.
      await tx
        .update(financeRule)
        .set({ payee: to })
        .where(and(eq(financeRule.workspaceId, workspaceId), either(financeRule.payee)));

      // Its details move with it. Merged, the other payee keeps its own and takes what it had none of.
      const renamed = !sameName(from, to);
      const [kept] = await tx.select().from(financePayee).where(payeeNamed(workspaceId, to));
      const [gone] = renamed ? await tx.select().from(financePayee).where(payeeNamed(workspaceId, from)) : [];
      const aliases = otherNames([...(kept?.aliases ?? []), ...(gone?.aliases ?? []), ...(renamed ? [from] : [])], to);
      if (kept && gone) await tx.delete(financePayee).where(eq(financePayee.id, gone.id));
      const own = kept ?? gone;
      if (own) await tx.update(financePayee).set({ name: to, aliases, ...(kept && gone && merged(kept, gone)) }).where(eq(financePayee.id, own.id));
      else if (aliases.length > 0) await tx.insert(financePayee).values({ workspaceId, name: to, aliases });
    });
    return entries.length;
  });
}

type Payee = typeof financePayee.$inferSelect;

/** One payee's details, with another's where it has none. A bank belongs with its account number. */
function merged(kept: Payee, gone: Payee): Partial<Payee> {
  const { bank, accountNumber } = kept.bank || kept.accountNumber ? kept : gone;
  return {
    kind: kept.kind ?? gone.kind,
    categoryId: kept.categoryId ?? gone.categoryId,
    accountId: kept.accountId ?? gone.accountId,
    contact: kept.contact ?? gone.contact,
    website: kept.website ?? gone.website,
    bank,
    accountNumber,
    notes: kept.notes ?? gone.notes,
    picture: kept.picture ?? gone.picture,
  };
}
