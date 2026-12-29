import type { AccountOption } from "@/components/form/money-fields";
import { accountKinds } from "@/lib/accounts";
import type { Format } from "@/lib/format";
import { coveredByBalance } from "@/lib/opening";
import type { FlowInput } from "@/lib/schemas";
import { toUnits } from "@/lib/money";
import type { EntryDetail } from "@/server/queries";
import type { RecordFormProps, RecordType } from "./record-form";

/** Transactions the record form can edit (payments and opening balances have their own flows). */
export const editableKinds = ["expense", "income", "payable", "receivable", "transfer", "refund"] as const;

/** Transactions you can get money back on. */
export const refundableKinds = ["expense", "payable"] as const;

const abs = (units: bigint) => (units < 0n ? -units : units);

/** The category lines of an expense, income or refund, largest first. */
function categoryLines(detail: EntryDetail, kind: "expense" | "income") {
  return detail.postings
    .filter((p) => p.accountKind === kind)
    .map((p) => ({ categoryId: p.accountId, units: abs(toUnits(p.amount)) }))
    .sort((a, b) => (b.units > a.units ? 1 : b.units < a.units ? -1 : 0));
}

/** Form values for editing an existing transaction. */
export function editDefaults(
  detail: EntryDetail,
  accounts: AccountOption[],
  format: Format,
): Pick<RecordFormProps, "type" | "flowDefaults" | "transferDefaults"> {
  const { entry, postings, document } = detail;
  // What was chosen before; one that wasn't covered yet (so never asked) is left to its day.
  const covered = coveredByBalance(
    postings.map((p) => accounts.find((a) => a.id === p.accountId)),
    entry.date,
  );
  const inOpening = covered.length > 0 ? entry.inOpening : undefined;
  const money = postings.find((p) => accountKinds[p.accountKind].group === "money");
  if (entry.kind === "transfer") {
    const from = postings.find((p) => p.amount.startsWith("-"))!;
    const to = postings.find((p) => !p.amount.startsWith("-"))!;
    return {
      type: "transfer",
      transferDefaults: {
        fromAccountId: from.accountId,
        toAccountId: to.accountId,
        amount: format.input(abs(toUnits(from.amount))),
        toAmount: from.currency !== to.currency ? format.input(abs(toUnits(to.amount))) : "",
        date: entry.date,
        description: entry.description,
        notes: entry.notes ?? "",
        inOpening,
        tagIds: detail.tags.map((tag) => tag.id),
      },
    };
  }
  const type: RecordType =
    entry.kind === "refund" ? "refund" : entry.kind === "expense" || entry.kind === "payable" ? "expense" : "income";
  const lines = categoryLines(detail, type === "income" ? "income" : "expense");
  const settled = entry.kind === "expense" || entry.kind === "income" || entry.kind === "refund";
  return {
    type,
    flowDefaults: {
      type,
      amount: format.input(detail.total),
      currency: entry.currency,
      date: entry.date,
      description: entry.description,
      counterparty: entry.counterparty ?? "",
      categoryId: lines.length === 1 ? lines[0].categoryId : "",
      splits: lines.length > 1 ? lines.map((line) => ({ categoryId: line.categoryId, amount: format.input(line.units) })) : [],
      settled,
      accountId: settled ? (money?.accountId ?? "") : "",
      accountAmount: settled && money && money.currency !== entry.currency ? format.input(abs(toUnits(money.amount))) : "",
      dueDate: document?.dueDate ?? "",
      reference: document?.reference ?? "",
      notes: entry.notes ?? "",
      inOpening,
      tagIds: detail.tags.map((tag) => tag.id),
    },
  };
}

/**
 * A refund of an expense: same category (the largest, for a split), payee, currency and
 * account. The amount stays empty, since refunds are often partial. Undefined once nothing is left.
 */
export function refundDefaults(detail: EntryDetail): Partial<FlowInput> | undefined {
  const { entry, postings } = detail;
  if (!(refundableKinds as readonly string[]).includes(entry.kind)) return undefined;
  const money = postings.find((p) => accountKinds[p.accountKind].group === "money");
  // What is left after the refunds already recorded from it.
  const left = detail.refunds.reduce((rest, refund) => rest - refund.total, detail.total);
  if (left <= 0n) return undefined;
  return {
    type: "refund",
    refundOfId: entry.id,
    currency: entry.currency,
    description: `Refund: ${entry.description}`,
    counterparty: entry.counterparty ?? "",
    categoryId: categoryLines(detail, "expense")[0]?.categoryId ?? "",
    tagIds: detail.tags.map((tag) => tag.id),
    ...(money ? { accountId: money.accountId } : {}),
  };
}
