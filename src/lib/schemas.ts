/**
 * Input schemas shared by the forms (react-hook-form) and the Server Actions, which parse
 * every call again. Amounts stay strings here; the service converts them to exact units.
 */
import { currentFormat } from "@/lib/format";
import { noticeKindKeys } from "@/lib/notices";
import { IMPORT_LIMIT } from "@/lib/bank-import";
import { z } from "zod";

import { categoryColorCount, categoryIcons, creatableKinds } from "@/lib/accounts";
import { cardNetworks } from "@/lib/account-details";
import { isIsoDate, isTimeZone } from "@/lib/dates";
import { isCurrency, isTooLarge, parseAmount } from "@/lib/money";
import { frequencies } from "@/lib/recurring";
import { tagColorKeys } from "@/lib/tags";
import { isPicture, websiteOf } from "@/lib/payee-picture";
import { memberRoles, workspaceColorKeys, workspaceStartKeys } from "@/lib/workspaces";

const positiveAmount = z
  .string()
  .trim()
  .min(1, "Enter an amount")
  .refine((value) => !isTooLarge(value), "That amount is too large")
  .refine((value) => (parseAmount(value) ?? 0n) > 0n, "Enter an amount above zero");
const optionalAmount = z
  .string()
  .trim()
  .optional()
  .refine((value) => !value || (parseAmount(value) ?? 0n) > 0n, "Enter an amount above zero");
const currency = z.string().refine(isCurrency, "Choose a currency");
const isoDate = z.iso.date("Pick a date").refine(isIsoDate, "Pick a date between 1900 and 2199");
const optionalDate = z.union([z.literal(""), isoDate]).optional();
const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1);
const fileIds = z.array(z.string()).max(20).default([]);
/** The entry's tags; saving replaces them all. */
const tagIds = z.array(id).max(20).default([]);

/** Refuses amounts with more decimals than the form's currency has. */
function checkDecimals(ctx: z.RefinementCtx, currency: string, amounts: [(string | number)[], string | undefined][]) {
  if (!isCurrency(currency)) return;
  for (const [path, value] of amounts) {
    if (!value?.trim() || parseAmount(value) === null) continue;
    const message = currentFormat().amountError(value, currency);
    if (message) ctx.addIssue({ code: "custom", path, message });
  }
}

/** One category's part of a split amount. */
const splitLine = z.object({
  categoryId: id.or(z.literal("")).refine(Boolean, "Choose a category"),
  amount: positiveAmount,
});
const splits = z.array(splitLine).max(20).default([]);

/** The amount and those of its lines, with where each was typed. */
const flowAmounts = (value: { amount: string; splits: { amount: string }[] }): [(string | number)[], string][] => [
  [["amount"], value.amount],
  ...value.splits.map((line, i): [(string | number)[], string] => [["splits", i, "amount"], line.amount]),
];

/** One category, or two or more lines on different ones that add up to the amount. */
function checkCategories(ctx: z.RefinementCtx, value: { amount: string; currency: string; categoryId?: string; splits: z.output<typeof splitLine>[] }) {
  if (value.splits.length === 0 && !value.categoryId) {
    ctx.addIssue({ code: "custom", path: ["categoryId"], message: "Choose a category" });
  }
  if (value.splits.length === 1) {
    ctx.addIssue({ code: "custom", path: ["splits"], message: "Add a second line, or remove the split" });
  }
  if (value.splits.length < 2) return;
  const total = parseAmount(value.amount);
  const sum = value.splits.reduce((acc, line) => acc + (parseAmount(line.amount) ?? 0n), 0n);
  if (total !== null && sum !== total) {
    ctx.addIssue({
      code: "custom",
      path: ["splits"],
      message: isCurrency(value.currency)
        ? `The lines add up to ${currentFormat().money(sum, value.currency)}, not ${currentFormat().money(total, value.currency)}`
        : `The lines add up to ${currentFormat().input(sum)}, not ${currentFormat().input(total)}`,
    });
  }
  const seen = new Set<string>();
  value.splits.forEach((line, index) => {
    if (line.categoryId && seen.has(line.categoryId)) {
      ctx.addIssue({ code: "custom", path: ["splits", index, "categoryId"], message: "Already on another line" });
    }
    seen.add(line.categoryId);
  });
}

/**
 * Dated on or before an account's stated balance: is it part of that balance already? Left out,
 * the day decides (`includedByDefault`).
 */
const inOpening = z.boolean().optional();

/**
 * Expense or income, paid now or left open as a payable / receivable; or a refund of an
 * expense (always money received). One category in `categoryId`, or two or more `splits`
 * that add up to `amount`.
 */
export const flowSchema = z
  .object({
    type: z.enum(["expense", "income", "refund"]),
    amount: positiveAmount,
    currency,
    date: isoDate,
    description: text(200).min(1, "Describe what it was"),
    counterparty: text(120).optional(),
    categoryId: z.string().optional(),
    splits,
    settled: z.boolean(),
    accountId: z.string().optional(),
    accountAmount: optionalAmount,
    dueDate: optionalDate,
    reference: text(80).optional(),
    notes: text(2000).optional(),
    /** The expense a new refund gives money back for. */
    refundOfId: z.string().optional(),
    inOpening,
    fileIds,
    tagIds,
  })
  .superRefine((value, ctx) => {
    checkDecimals(ctx, value.currency, flowAmounts(value));
    checkCategories(ctx, value);
    if (value.type === "refund" && !value.settled) {
      ctx.addIssue({ code: "custom", path: ["settled"], message: "Record a refund once the money is back" });
    }
    if (value.settled && !value.accountId) {
      ctx.addIssue({ code: "custom", path: ["accountId"], message: "Choose an account" });
    }
    if (!value.settled && !value.counterparty) {
      ctx.addIssue({
        code: "custom",
        path: ["counterparty"],
        message: value.type === "expense" ? "Who do you owe?" : "Who owes you?",
      });
    }
  });
export type FlowInput = z.input<typeof flowSchema>;

export const transferSchema = z
  .object({
    fromAccountId: id.or(z.literal("")).refine(Boolean, "Choose an account"),
    toAccountId: id.or(z.literal("")).refine(Boolean, "Choose an account"),
    amount: positiveAmount,
    toAmount: optionalAmount,
    date: isoDate,
    description: text(200).min(1, "Describe the transfer"),
    notes: text(2000).optional(),
    inOpening,
    fileIds,
    tagIds,
  })
  .refine((value) => value.fromAccountId !== value.toAccountId, {
    path: ["toAccountId"],
    message: "Choose a different account",
  });
export type TransferInput = z.input<typeof transferSchema>;

/** Pay a payable or collect a receivable (fully or partly). */
export const settleSchema = z.object({
  documentId: id,
  amount: positiveAmount,
  accountId: id.or(z.literal("")).refine(Boolean, "Choose an account"),
  accountAmount: optionalAmount,
  /** Also record what the card charges on top. */
  cardFee: z.boolean().optional(),
  date: isoDate,
  inOpening,
  fileIds,
});
export type SettleInput = z.input<typeof settleSchema>;

/**
 * A bill is paid, and an invoice collected, on or after its own date. Paid earlier, the cash
 * would leave before the spending is counted and the ledger would show the other side owing you.
 */
export function settleDateError(kind: "payable" | "receivable", issueDate: string) {
  return kind === "payable"
    ? `This bill is dated ${currentFormat().date(issueDate)}, so it can’t be paid before then. To record an earlier payment, change the bill’s date first.`
    : `This invoice is dated ${currentFormat().date(issueDate)}, so it can’t be received before then. To record it earlier, change the invoice’s date first.`;
}

/** The settle form's schema for one bill or invoice: no date before the item's own. */
export function settleSchemaFor(document: { kind: "payable" | "receivable"; issueDate: string }) {
  return settleSchema.refine((value) => value.date >= document.issueDate, {
    path: ["date"],
    message: settleDateError(document.kind, document.issueDate),
  });
}

const categoryIconSchema = z.string().refine((value) => categoryIcons.includes(value), "Choose an icon").optional();

const amountText = z.string().trim().refine((value) => !value || (parseAmount(value) ?? -1n) >= 0n, "Enter a number").optional();
const dayOfMonth = z.string().trim().refine((value) => !value || /^([1-9]|[12]\d|3[01])$/.test(value), "A day from 1 to 31").optional();

/** A money account's bank, card or loan facts. Only the ends of card numbers are taken. */
const accountDetailsSchema = z.object({
  institution: text(80).optional(),
  accountNumber: text(40).optional(),
  holder: text(80).optional(),
  interestRate: z.string().trim().refine((value) => !value || /^\d{1,3}([.,]\d{1,4})?$/.test(value), { error: () => `A percentage, such as ${currentFormat().decimal("4.5")}` }).optional(),
  cardNetwork: z.union([z.literal(""), z.enum(cardNetworks.map((n) => n.value))]).optional(),
  last4: z.string().trim().refine((value) => !value || /^\d{4}$/.test(value), "The last 4 digits only").optional(),
  expiry: z.string().trim().refine((value) => !value || /^(0[1-9]|1[0-2])\/\d{2}$/.test(value), "As MM/YY, such as 08/29").optional(),
  cardFee: z.string().trim().refine((value) => !value || /^\d{1,2}([.,]\d{1,4})?$/.test(value), { error: () => `A percentage, such as ${currentFormat().decimal("0.9")}` }).optional(),
  creditLimit: amountText,
  lowBalance: amountText,
  statementDay: dayOfMonth,
  dueDay: dayOfMonth,
  originalAmount: amountText,
  monthlyPayment: amountText,
  endDate: optionalDate,
  notes: text(500).optional(),
});

export const accountSchema = z
  .object({
    /** May be left empty for a money account with a bank: it is then named after both. */
    name: text(80),
    kind: z.enum(creatableKinds as [string, ...string[]], "Choose a type"),
    currency: z.string().optional(),
    icon: categoryIconSchema,
    /** When the balance was that; today when left empty. */
    openingDate: optionalDate,
    openingBalance: z
      .string()
      .trim()
      .optional()
      .refine((value) => !value || parseAmount(value) !== null, "Enter a number"),
    details: accountDetailsSchema.optional(),
    /** The same account held in further currencies, each an account of its own. */
    others: z
      .array(
        z.object({
          currency: z.string().refine(isCurrency, "Choose a currency"),
          openingBalance: z.string().trim().refine((value) => !value || parseAmount(value) !== null, "Enter a number").optional(),
          accountNumber: text(40).optional(),
        }),
      )
      .max(5)
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.name && !value.details?.institution) ctx.addIssue({ code: "custom", path: ["name"], message: "Name the account" });
    value.others?.forEach((other, i) => checkDecimals(ctx, other.currency, [[["others", i, "openingBalance"], other.openingBalance]]));
    checkDecimals(ctx, value.currency ?? "", [[["openingBalance"], value.openingBalance]]);
    const needsCurrency = !["expense", "income"].includes(value.kind);
    if (needsCurrency && !isCurrency(value.currency ?? "")) {
      ctx.addIssue({ code: "custom", path: ["currency"], message: "Choose a currency" });
    }
  });
export type AccountInput = z.input<typeof accountSchema>;

export const updateAccountSchema = z.object({
  id,
  name: text(80).min(1, "Name the account"),
  kind: z.enum(creatableKinds as [string, ...string[]]),
  details: accountDetailsSchema,
});
export type UpdateAccountInput = z.input<typeof updateAccountSchema>;

export const openingDateSchema = z.object({ entryId: id, date: isoDate });

/** The transactions ticked in a list: a page of them, or a rule's preview. */
const selection = z.array(id).min(1, "Select at least one transaction").max(500);
export const bulkCategorySchema = z.object({ ids: selection, categoryId: id });
export const bulkTagSchema = z.object({ ids: selection, tagId: id, remove: z.boolean().default(false) });
export const bulkDeleteSchema = z.object({ ids: selection });
export const applyRuleSchema = z.object({ ruleId: id, ids: selection });

/** A new expected amount for a recurring item; checked against its currency when saved. */
export const recurringAmountSchema = z.object({ id, amount: z.string().trim().max(40) });

export const reconcileSchema = z.object({
  accountId: id,
  date: isoDate,
  /** As the statement shows it: a card's amount owed is positive. */
  balance: z
    .string()
    .trim()
    .min(1, "Enter the statement balance")
    .refine((value) => parseAmount(value) !== null, "Enter a number"),
  pendingEntryIds: z.array(id).max(1000).default([]),
});
export type ReconcileInput = z.input<typeof reconcileSchema>;

export const renameAccountSchema = z.object({ id, name: text(80).min(1, "Name the account"), icon: categoryIconSchema, color: z.number().int().min(1).max(categoryColorCount.expense).optional() });

export const settingsSchema = z.object({
  baseCurrency: currency,
  timeZone: z.string().refine(isTimeZone, "Choose a valid time zone"),
});
export type SettingsInput = z.input<typeof settingsSchema>;

/** A payee's or workspace's own picture: left out to keep it, empty to take it away. */
const picture = z.string().refine((value) => !value || isPicture(value), "That picture couldn't be used. Try another one.").optional();

/** What applies to everyone in the workspace; the base currency has a form of its own. */
export const workspaceSchema = z.object({
  name: z.string().trim().min(1, "Give the workspace a name").max(60, "At most 60 characters"),
  timeZone: settingsSchema.shape.timeZone,
  color: z.enum(workspaceColorKeys, "Choose a colour"),
  picture,
});
export type WorkspaceInput = z.input<typeof workspaceSchema>;

export const newWorkspaceSchema = settingsSchema
  .extend({
    name: workspaceSchema.shape.name,
    start: z.enum(workspaceStartKeys).default("personal"),
    /** For a copy: the workspace it is of. */
    copyFrom: z.string().max(64).optional(),
  })
  .refine(({ start, copyFrom }) => start !== "copy" || copyFrom, { path: ["copyFrom"], message: "Choose a workspace to copy" });
export type NewWorkspaceInput = z.input<typeof newWorkspaceSchema>;

export const inviteSchema = z.object({ email: z.email("Enter a valid email"), role: z.enum(memberRoles) });
export type InviteInput = z.input<typeof inviteSchema>;

export const currencySchema = settingsSchema.pick({ baseCurrency: true });

/** What the notifications list: how far ahead, and whether money coming in shows too. */
export const noticeSchema = z.object({
  noticeDays: z.number().int().min(1, "At least 1 day").max(60, "At most 60 days"),
  noticeIncome: z.boolean(),
  noticeOff: z.array(z.enum(noticeKindKeys)).default([]),
});
/** `days` empty means for good. */
export const hideNoticeSchema = z.object({ key: text(2000).min(1), days: z.union([z.literal(1), z.literal(7)]).nullable() });
export const showNoticeSchema = z.object({ key: text(2000).min(1) });
export type NoticeInput = z.input<typeof noticeSchema>;

/* ------------------------------ Tags and payees ------------------------------ */

export const tagSchema = z.object({
  name: text(40).min(1, "Name the tag"),
  color: z.enum(tagColorKeys, "Choose a colour"),
});
export type TagInput = z.input<typeof tagSchema>;

export const payeeSchema = z.object({ name: text(120).min(1, "Enter a name") });
export type PayeeInput = z.input<typeof payeeSchema>;

const optional = (max: number) => text(max).optional().default("");

export const payeeDetailsSchema = z.object({
  name: text(120).min(1, "Enter a name"),
  kind: z.enum(["", "shop", "company", "person"]).default(""),
  categoryId: optional(64),
  accountId: optional(64),
  contact: optional(200),
  website: optional(200).refine((value) => !value || websiteOf(value) !== null, "Enter a website, like example.com"),
  bank: optional(120),
  accountNumber: optional(60),
  /** One on a line, as the form has them, or a list. */
  aliases: z
    .union([z.string(), z.array(z.string())])
    .default("")
    .transform((value) => (typeof value === "string" ? value.split("\n") : value).map((line) => line.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(120, "Keep each name under 120 characters")).max(50, "At most 50 names")),
  notes: optional(2000),
  picture,
});
export type PayeeDetailsInput = z.input<typeof payeeDetailsSchema>;

/** Renames a payee on every transaction, open item and recurring item that uses it. */
export const renamePayeeSchema = z.object({
  from: text(120).min(1),
  to: text(120).min(1, "Enter a name"),
});
export type RenamePayeeInput = z.input<typeof renamePayeeSchema>;

/** At most a thousand billion for one, either way round. */
const isRate = (value: string) => /^\d{1,12}([.,]\d{1,12})?$/.test(value) && /[1-9]/.test(value);

export const rateSchema = z.object({
  currency,
  rate: z
    .string()
    .trim()
    .refine(isRate, "Enter a rate above zero"),
  /** What 1 currency costs to buy, when it differs from `rate`. */
  buyRate: z
    .string()
    .trim()
    .refine((value) => value === "" || isRate(value), "Enter a rate above zero, or leave it empty")
    .optional(),
  date: isoDate,
  /** The rates were typed as 1 base = ? currency. */
  perBase: z.boolean().optional(),
});
export type RateInput = z.input<typeof rateSchema>;

/* ------------------------------- Recurring ------------------------------- */

/** A bill, subscription or income that repeats. */
export const recurringSchema = z
  .object({
    type: z.enum(["expense", "income"]),
    name: text(120).min(1, "Who is it paid to or received from?"),
    description: text(200).optional(),
    amount: positiveAmount,
    currency,
    /** One category, or `splits` that add up to the amount. */
    categoryId: z.string().optional(),
    splits,
    accountId: z.string().optional(),
    frequency: z.enum(Object.keys(frequencies) as [keyof typeof frequencies, ...(keyof typeof frequencies)[]], "Choose how often"),
    nextDate: isoDate,
    endDate: optionalDate,
  })
  .superRefine((value, ctx) => {
    checkDecimals(ctx, value.currency, flowAmounts(value));
    checkCategories(ctx, value);
  })
  .refine((value) => !value.endDate || value.endDate >= value.nextDate, {
    path: ["endDate"],
    message: "The end date comes before the next date",
  });
export type RecurringInput = z.input<typeof recurringSchema>;

/** Record the next occurrence of a recurring item: paid now, or left open as a bill or invoice. */
export const occurrenceSchema = z
  .object({
    recurringId: id,
    /** The occurrence being recorded, to catch a double submit. */
    occurrence: isoDate,
    amount: positiveAmount,
    currency,
    categoryId: z.string().optional(),
    splits,
    settled: z.boolean(),
    accountId: z.string().optional(),
    accountAmount: optionalAmount,
    date: isoDate,
    inOpening,
    /** Makes this amount and its categories the recurring item's own, for the occurrences that follow. */
    updateAmount: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    checkDecimals(ctx, value.currency, flowAmounts(value));
    checkCategories(ctx, value);
  })
  .refine((value) => !value.settled || value.accountId, { path: ["accountId"], message: "Choose an account" });
export type OccurrenceInput = z.input<typeof occurrenceSchema>;

export const skipOccurrenceSchema = z.object({ recurringId: id, occurrence: isoDate });

/* --------------------------------- Budget --------------------------------- */

export const budgetSchema = z.object({
  categoryId: id,
  month: isoDate,
  /** Empty removes the budget. */
  amount: z
    .string()
    .trim()
    .refine((value) => !value || (parseAmount(value) ?? -1n) >= 0n, "Enter an amount"),
});
export type BudgetInput = z.input<typeof budgetSchema>;

export const copyBudgetSchema = z.object({ month: isoDate });

/* --------------------------------- Goals --------------------------------- */

export const goalSchema = z
  .object({
    name: text(80).min(1, "Name the goal"),
    targetAmount: positiveAmount,
    currency: z.string(),
    targetDate: optionalDate,
    accountId: z.string().optional(),
    savedAmount: z
      .string()
      .trim()
      .optional()
      .refine((value) => !value || (parseAmount(value) ?? -1n) >= 0n, "Enter an amount"),
  })
  .superRefine((value, ctx) => {
    checkDecimals(ctx, value.currency, [[["targetAmount"], value.targetAmount], [["savedAmount"], value.savedAmount]]);
    if (!value.accountId && !isCurrency(value.currency)) {
      ctx.addIssue({ code: "custom", path: ["currency"], message: "Choose a currency" });
    }
  });
export type GoalInput = z.input<typeof goalSchema>;

/* -------------------------------- Profile -------------------------------- */

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  displayName: z.string().trim().max(40),
});

export type ProfileValues = z.infer<typeof profileSchema>;

/* -------------------------------- Rules -------------------------------- */

export const ruleSchema = z
  .object({
    match: text(120).min(1, "Enter the text to look for"),
    type: z.enum(["expense", "income"]),
    amountOver: optionalAmount,
    categoryId: z.string().default(""),
    tagId: z.string().default(""),
    payee: text(120).default(""),
  })
  .refine((rule) => rule.categoryId || rule.tagId || rule.payee, {
    path: ["categoryId"],
    message: "Choose a category, a tag or a payee",
  });
export type RuleInput = z.input<typeof ruleSchema>;
export const ruleEnabledSchema = z.object({ id, enabled: z.boolean() });
export const ruleOrderSchema = z.object({ ids: z.array(id).min(1).max(500) });

const importRow = z.object({
  date: isoDate,
  description: text(200).min(1, "Every row needs a description"),
  payee: text(120),
  /** Signed, as the bank has it: negative is money out. */
  amount: z.string().regex(/^-?\d{1,14}\.\d{1,4}$/),
});

export const importPreviewSchema = z.object({
  accountId: id,
  rows: z.array(importRow).min(1, "Nothing to import").max(IMPORT_LIMIT, `Import at most ${IMPORT_LIMIT} rows at a time`),
});
export type ImportPreviewInput = z.input<typeof importPreviewSchema>;

export const importSchema = z.object({
  accountId: id,
  /** Rows from before an opening balance are part of it, so today's balance doesn't change. */
  keepBalance: z.boolean().default(true),
  rows: z
    .array(importRow.extend({ target: z.object({ kind: z.enum(["category", "refund", "transfer"]), id }), tagIds }))
    .min(1, "Nothing to import")
    .max(IMPORT_LIMIT, `Import at most ${IMPORT_LIMIT} rows at a time`),
});
export type ImportInput = z.input<typeof importSchema>;
