"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";

import { CardFeeSwitch, useCardFee } from "@/components/form/card-fee-switch";
import { dialogActions } from "@/components/form/dialog-actions";
import { OpeningBalanceField } from "@/components/form/opening-balance";
import { PayeeField } from "@/components/form/payee-field";
import { FormError, SwitchField, TextareaField, TextField } from "@/components/form/fields";
import { SplitField, useSplit } from "@/components/form/split-field";
import { FileUpload } from "@/components/files/file-upload";
import { useUploads } from "@/components/files/use-uploads";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { useDialogForm } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import type { UploadedFile } from "@/lib/files";
import { type LastTimes, type PayeeChoice, payeeDefault, type PayeeDefault, payeeFill } from "@/lib/payees";
import { amountInBase, applyRules, type Rule } from "@/lib/rules";
import type { TagOption } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { saveFlow, saveTransfer } from "@/server/actions";
import { flowSchema, transferSchema, type FlowInput, type TransferInput } from "@/lib/schemas";
import { AccountField, CurrencyField, IsoDateField, type AccountOption } from "@/components/form/money-fields";
import { TagPicker } from "./tag-picker";

export type RecordType = "expense" | "income" | "transfer" | "refund";
type FlowType = Exclude<RecordType, "transfer">;

export type RecordFormProps = {
  type: RecordType;
  /** Set when editing an existing transaction. */
  entryId?: string;
  flowDefaults?: Partial<FlowInput>;
  transferDefaults?: Partial<TransferInput>;
  attachments?: UploadedFile[];
  accounts: { money: AccountOption[]; expense: AccountOption[]; income: AccountOption[] };
  currencies: string[];
  counterparties: PayeeChoice[];
  tags: TagOption[];
  /** Fill in the category and tags of a new transaction. */
  rules?: Rule[];
  /** What 1 of each other currency is worth in the base currency, for rules that look at the amount. */
  rates?: Record<string, string>;
  /** The category and account each payee fills in. */
  payeeDefaults?: PayeeDefault[];
  lastTimes?: LastTimes;
  baseCurrency: string;
  today: string;
  storageEnabled: boolean;
  /**
   * Set by the add dialog: called after saving and on Cancel, in place of going to the
   * transaction. The form then also drops its card, as the dialog is its frame.
   */
  onDone?: () => void;
};

const types: { value: RecordType; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
  { value: "refund", label: "Refund" },
];

/** Record an expense, income, transfer or refund. Editing keeps the type fixed. */
export function RecordForm(props: RecordFormProps) {
  const [type, setType] = useState<RecordType>(props.type);
  // The amount takes focus when the page opens, not after a type change: focus then stays on the
  // type picker, so arrow keys keep moving through the types.
  const [typeChanged, setTypeChanged] = useState(false);
  const form =
    type === "transfer" ? (
      <TransferForm {...props} />
    ) : (
      <FlowForm key={type} {...props} type={type} autoFocus={!typeChanged} />
    );

  return (
    <div className="flex flex-col gap-4">
      {!props.entryId && (
        <SegmentedControl
          label="Type"
          items={types}
          value={type}
          onValueChange={(next) => {
            setType(next);
            setTypeChanged(true);
          }}
          className={cn("grid w-full grid-cols-4", !props.onDone && "sm:max-w-md")}
        />
      )}
      {props.onDone ? (
        form
      ) : (
        <Card>
          <CardContent className="pt-5">{form}</CardContent>
        </Card>
      )}
    </div>
  );
}

/* ----------------------- Expense / income / refund ----------------------- */

const copy: Record<FlowType, { placeholder: string; account: string; payee: string; converted: string; saved: string }> = {
  expense: {
    placeholder: "Groceries at the market",
    account: "Paid from",
    payee: "Paid to (optional)",
    converted: "Charged",
    saved: "Expense recorded",
  },
  income: {
    placeholder: "December salary",
    account: "Received in",
    payee: "Received from (optional)",
    converted: "Credited",
    saved: "Income recorded",
  },
  refund: {
    placeholder: "Returned the winter boots",
    account: "Refunded to",
    payee: "Refunded by (optional)",
    converted: "Credited",
    saved: "Refund recorded",
  },
};

function FlowForm({
  type,
  entryId,
  flowDefaults,
  attachments = [],
  accounts,
  currencies,
  counterparties,
  tags,
  rules,
  rates,
  payeeDefaults,
  lastTimes,
  baseCurrency,
  today,
  storageEnabled,
  onDone,
  autoFocus,
}: RecordFormProps & { type: FlowType; autoFocus: boolean }) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const uploads = useUploads();
  const text = copy[type];
  // The dialog is one narrow column; the edit page pairs related fields.
  const pair = cn("grid gap-4", !onDone && "sm:grid-cols-2");
  const refund = type === "refund";
  const categories = type === "income" ? accounts.income : accounts.expense;

  const defaults: FlowInput = {
    amount: "",
    currency: baseCurrency,
    date: today,
    description: "",
    counterparty: "",
    categoryId: "",
    splits: [],
    settled: true,
    accountId: accounts.money.length === 1 ? accounts.money[0].id : "",
    accountAmount: "",
    dueDate: "",
    reference: "",
    notes: "",
    refundOfId: "",
    fileIds: [],
    tagIds: [],
    // Undecided. Named here, or its switch would count as a change nobody made.
    inOpening: undefined,
    // Values meant for another type (a refund's, after switching to Expense) don't carry over.
    ...(flowDefaults?.type && flowDefaults.type !== type ? undefined : flowDefaults),
    type,
    // A refund is always money received: there is no "not yet" switch to undo `settled: false`.
    ...(refund ? { settled: true } : undefined),
  };
  const form = useForm<FlowInput>({
    resolver: zodResolver(flowSchema) as Resolver<FlowInput>,
    defaultValues: defaults,
  });
  const {
    control,
    register,
    handleSubmit,
    reset,
    getValues,
    setValue,
    getFieldState,
    formState: { errors, isSubmitting, isSubmitted, isDirty },
  } = form;
  const [settled, currency, accountId, amount] = useWatch({ control, name: ["settled", "currency", "accountId", "amount"] });
  const account = accounts.money.find((a) => a.id === accountId);
  const converted = settled && account?.currency && account.currency !== currency;
  const charged = useWatch({ control, name: "accountAmount" });
  const date = useWatch({ control, name: "date" });

  const split = useSplit(form, currency);
  const isSplit = split.active;
  const cardFee = useCardFee(form, type === "expense" && settled ? account : undefined, categories);
  useDialogForm({ dirty: isDirty || uploads.busy || cardFee.on, busy: isSubmitting });

  /* Rules: a matching payee or description fills in the category and adds tags, as long as the
     user hasn't chosen a category themselves. What a rule added goes again when it stops matching. */
  const [payee, description] = useWatch({ control, name: ["counterparty", "description"] });
  const ruled = useRef<{ categoryId?: string; tagIds: string[] }>({ tagIds: [] });
  // The account and currency the payee brought, and what was there before. Afresh for "add another".
  const [round, setRound] = useState(0);
  const brought = useRef<{ round: number; for?: string; before?: Pick<FlowInput, "accountId" | "currency"> }>({ round });
  useEffect(() => {
    if (entryId || type === "refund") return;
    const next = applyRules(rules ?? [], { type, payee, description, amount: amountInBase(amount, currency, baseCurrency, rates ?? {}) });
    // A rule says more than the payee does, which fills in what no rule covers.
    const last = lastTimes?.[payee?.trim().toLowerCase() ?? ""]?.[type];
    const fill = payeeFill(payeeDefault(payeeDefaults ?? [], payee), last, { categories, accounts: accounts.money });
    const wantedCategory = next.categoryId ?? fill.categoryId;
    const category = getValues("categoryId");
    if (!isSplit && (!category || category === ruled.current.categoryId)) {
      const wanted = wantedCategory ?? "";
      if (wanted !== category) setValue("categoryId", wanted, { shouldValidate: isSubmitted });
      ruled.current.categoryId = wantedCategory;
    }
    const chosen = getValues("tagIds") ?? [];
    const own = chosen.filter((tag) => !ruled.current.tagIds.includes(tag));
    const added = next.tagIds.filter((tag) => !own.includes(tag));
    if ([...own, ...added].join() !== chosen.join()) setValue("tagIds", [...own, ...added]);
    ruled.current.tagIds = added;

    // The account follows the payee until one is picked by hand, and goes back when it no longer
    // applies. Once for each payee: what is changed afterwards stays.
    if (brought.current.round !== round) brought.current = { round };
    const { before } = brought.current;
    const wanted = fill.account ? { accountId: fill.account.id, currency: fill.account.currency ?? undefined } : before;
    const key = wanted && `${wanted.accountId} ${wanted.currency}`;
    if (key === brought.current.for || getFieldState("accountId").isDirty) return;
    brought.current = fill.account ? { round, for: key, before: before ?? { accountId: getValues("accountId"), currency: getValues("currency") } } : { round };
    if (!wanted) return;
    if (wanted.accountId !== getValues("accountId")) setValue("accountId", wanted.accountId);
    if (wanted.currency && wanted.currency !== getValues("currency") && !getFieldState("currency").isDirty) setValue("currency", wanted.currency);
    // `categories` and `accounts` are rebuilt on every render from the same props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, rules, rates, payeeDefaults, lastTimes, type, payee, description, amount, currency, isSplit, entryId, getValues, setValue, getFieldState, isSubmitted]);

  async function submit(values: FlowInput, another: boolean) {
    setServerError(undefined);
    const result = await uploads.save((fileIds) => saveFlow({ ...cardFee.apply(values), fileIds }, entryId));
    if (!result.ok) return setServerError(result.error);
    toast.success(entryId ? "Transaction updated" : text.saved);
    if (another) {
      split.reset();
      cardFee.setOn(false);
      setRound(round + 1);
      reset({ ...defaults, splits: [], currency: values.currency, date: values.date, settled: values.settled, accountId: values.accountId });
      return;
    }
    if (onDone) onDone();
    else router.push(entryId ? `/transactions/${entryId}` : "/transactions");
  }

  return (
    <form onSubmit={handleSubmit((v) => submit(v, false))} noValidate className="flex flex-col gap-5">
      <div className="grid gap-4 grid-cols-[minmax(0,1fr)_9rem] sm:grid-cols-[minmax(0,1fr)_12rem]">
        <TextField
          label="Amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder={format.decimal("0.00")}
          autoFocus={autoFocus && !entryId}
          description={format.amountHint(amount, currency) ?? (refund ? "What you got back" : undefined)}
          error={errors.amount?.message}
          {...register("amount", { onChange: split.rebalance })}
        />
        <CurrencyField control={control} name="currency" label="Currency" preferred={currencies} />
      </div>

      <PayeeField
        label={settled ? text.payee : type === "expense" ? "Owed to" : "Owed by"}
        control={control}
        name="counterparty"
        payees={counterparties}
        required={!settled}
      />

      <TextField
        label="Description"
        placeholder={text.placeholder}
        error={errors.description?.message}
        {...register("description")}
      />

      <IsoDateField control={control} name="date" label="Date" max={settled ? today : undefined} />

      <div className="rounded-lg border border-border p-4">
        {!refund && (
          <SwitchField
            control={control}
            name="settled"
            label={type === "expense" ? "Already paid" : "Already received"}
            description={
              settled
                ? type === "expense"
                  ? "Paid now from one of your accounts."
                  : "Received now in one of your accounts."
                : type === "expense"
                  ? "Not paid yet: it becomes a payable you settle later."
                  : "Not received yet: it becomes a receivable you collect later."
            }
          />
        )}

        <div className={cn(pair, !refund && "mt-4")}>
          {settled ? (
            <>
              <AccountField
                control={control}
                name="accountId"
                label={text.account}
                accounts={accounts.money}
                onValueChange={(picked) => {
                  // Follow the account's currency until the currency is picked by hand.
                  if (picked?.currency && !getFieldState("currency").isDirty) setValue("currency", picked.currency);
                }}
              />
              {converted && (
                <TextField
                  label={`${text.converted} in ${account!.currency}`}
                  inputMode="decimal"
                  autoComplete="off"
                  description={
                    format.amountHint(charged, account!.currency!) ??
                    `What ${account!.name} actually ${type === "expense" ? "paid" : "received"}${cardFee.on ? ", without the fee" : ""}`
                  }
                  error={errors.accountAmount?.message}
                  {...register("accountAmount")}
                />
              )}
            </>
          ) : (
            <>
              <IsoDateField control={control} name="dueDate" label="Due date (optional)" placeholder="No due date" />
              <TextField
                label="Reference (optional)"
                placeholder="Invoice number"
                autoComplete="off"
                error={errors.reference?.message}
                {...register("reference")}
              />
            </>
          )}
        </div>
        {cardFee.fee && (
          <div className="mt-4 border-t border-border pt-4">
            <CardFeeSwitch card={cardFee} />
          </div>
        )}
      </div>
      {settled && <OpeningBalanceField control={control} name="inOpening" accounts={[account]} date={date} />}

      <SplitField split={split} categories={categories} description={refund ? "The expense category it comes off" : undefined} />

      <TextareaField label="Notes (optional)" rows={2} error={errors.notes?.message} {...register("notes")} />

      <Controller
        control={control}
        name="tagIds"
        render={({ field }) => <TagPicker id="flow-tags" tags={tags} value={field.value ?? []} onChange={field.onChange} />}
      />

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Receipts and documents</span>
        {attachments.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {attachments.length} file{attachments.length === 1 ? " is" : "s are"} already attached. Manage them on the
            transaction page.
          </p>
        )}
        <FileUpload {...uploads.field} enabled={storageEnabled} />
      </div>

      <FormError message={serverError} />
      <FormActions entryId={entryId} onDone={onDone} busy={isSubmitting} uploading={uploads.uploading} onAnother={handleSubmit((v) => submit(v, true))} />
    </form>
  );
}

/** Cancel and save, at the right; in the dialog they stay at its foot. */
function FormActions({
  entryId,
  onDone,
  busy,
  uploading,
  onAnother,
}: Pick<RecordFormProps, "entryId" | "onDone"> & { busy: boolean; uploading: boolean; onAnother: () => void }) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end", onDone && dialogActions)}>
      {!entryId && (
        <Button type="button" variant="ghost" className="px-2 text-muted-foreground max-sm:order-last max-sm:col-span-2 sm:mr-auto" disabled={busy || uploading} onClick={onAnother}>
          Save and add another
        </Button>
      )}
      <CancelButton entryId={entryId} onDone={onDone} />
      <Button type="submit" disabled={busy || uploading}>
        {busy ? "Saving…" : uploading ? "Uploading…" : entryId ? "Save changes" : "Add transaction"}
      </Button>
    </div>
  );
}

/** Back to the transaction (editing), or closes the add dialog. */
function CancelButton({ entryId, onDone }: Pick<RecordFormProps, "entryId" | "onDone">) {
  if (onDone) {
    return (
      <Button type="button" variant="outline" onClick={onDone}>
        Cancel
      </Button>
    );
  }
  return (
    <Button variant="outline" render={<Link href={entryId ? `/transactions/${entryId}` : "/transactions"} />}>
      Cancel
    </Button>
  );
}

/* -------------------------------- Transfer -------------------------------- */

function TransferForm({
  entryId,
  transferDefaults,
  accounts,
  tags,
  today,
  storageEnabled,
  onDone,
}: RecordFormProps) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const uploads = useUploads();

  const defaults: TransferInput = {
    fromAccountId: "",
    toAccountId: "",
    amount: "",
    toAmount: "",
    date: today,
    description: "Transfer",
    notes: "",
    fileIds: [],
    tagIds: [],
    // Undecided. Named here, or its switch would count as a change nobody made.
    inOpening: undefined,
    ...transferDefaults,
  };
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<TransferInput>({
    resolver: zodResolver(transferSchema) as Resolver<TransferInput>,
    defaultValues: defaults,
  });
  const [fromId, toId] = useWatch({ control, name: ["fromAccountId", "toAccountId"] });
  useDialogForm({ dirty: isDirty || uploads.busy, busy: isSubmitting });
  const from = accounts.money.find((a) => a.id === fromId);
  const to = accounts.money.find((a) => a.id === toId);
  const converted = from && to && from.currency !== to.currency;
  const [sent, arrived] = useWatch({ control, name: ["amount", "toAmount"] });
  const date = useWatch({ control, name: "date" });

  async function submit(values: TransferInput, another: boolean) {
    setServerError(undefined);
    const result = await uploads.save((fileIds) => saveTransfer({ ...values, fileIds }, entryId));
    if (!result.ok) return setServerError(result.error);
    toast.success(entryId ? "Transfer updated" : "Transfer recorded");
    if (another) {
      reset({ ...defaults, date: values.date });
      return;
    }
    if (onDone) onDone();
    else router.push(entryId ? `/transactions/${entryId}` : "/transactions");
  }

  if (accounts.money.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        Transfers move money between two of your accounts.{" "}
        <Link href="/accounts" onClick={onDone} className="font-medium text-foreground underline underline-offset-4">
          Add another account
        </Link>{" "}
        first.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit((v) => submit(v, false))} noValidate className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        Between your own accounts, such as moving savings or paying off a card or loan. Record loan interest as a separate expense.
      </p>
      <div className={cn("grid gap-4", !onDone && "sm:grid-cols-2")}>
        <AccountField control={control} name="fromAccountId" label="From" accounts={accounts.money} />
        <AccountField control={control} name="toAccountId" label="To" accounts={accounts.money} />
      </div>
      <div className={cn("grid gap-4", !onDone && "sm:grid-cols-2")}>
        <TextField
          label={from?.currency ? `Amount (${from.currency})` : "Amount"}
          inputMode="decimal"
          autoComplete="off"
          placeholder={format.decimal("0.00")}
          description={format.amountHint(sent, from?.currency ?? undefined)}
          error={errors.amount?.message}
          {...register("amount")}
        />
        {converted && (
          <TextField
            label={`Arrived (${to.currency})`}
            inputMode="decimal"
            autoComplete="off"
            description={format.amountHint(arrived, to.currency ?? undefined) ?? `What ${to.name} received`}
            error={errors.toAmount?.message}
            {...register("toAmount")}
          />
        )}
        <IsoDateField control={control} name="date" label="Date" max={today} />
      </div>
      <OpeningBalanceField control={control} name="inOpening" accounts={[from, to]} date={date} />
      <TextField label="Description" error={errors.description?.message} {...register("description")} />
      <TextareaField label="Notes (optional)" rows={2} error={errors.notes?.message} {...register("notes")} />
      <Controller
        control={control}
        name="tagIds"
        render={({ field }) => (
          <TagPicker id="transfer-tags" tags={tags} value={field.value ?? []} onChange={field.onChange} />
        )}
      />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Documents</span>
        <FileUpload {...uploads.field} enabled={storageEnabled} />
      </div>
      <FormError message={serverError} />
      <FormActions entryId={entryId} onDone={onDone} busy={isSubmitting} uploading={uploads.uploading} onAnother={handleSubmit((v) => submit(v, true))} />
    </form>
  );
}
