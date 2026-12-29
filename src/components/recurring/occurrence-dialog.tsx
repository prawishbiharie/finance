"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { CardFeeSwitch, useCardFee } from "@/components/form/card-fee-switch";
import { CheckboxField, FormError, SwitchField, TextField } from "@/components/form/fields";
import { AccountField, IsoDateField, type AccountOption } from "@/components/form/money-fields";
import { OpeningBalanceField } from "@/components/form/opening-balance";
import { SplitField, useSplit } from "@/components/form/split-field";
import { useFormat } from "@/components/format";
import { PayToLine } from "@/components/pay-to";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, useDialogForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { parseAmount, toUnits } from "@/lib/money";
import type { PayTo } from "@/lib/payees";
import { occurrenceSchema, type OccurrenceInput } from "@/lib/schemas";
import { sameParts, type SplitLine } from "@/lib/splits";
import { recordOccurrence } from "@/server/actions";

export type OccurrenceTarget = {
  recurringId: string;
  name: string;
  type: "expense" | "income";
  /** The date it is due. */
  occurrence: string;
  /** Decimal string. */
  amount: string;
  currency: string;
  categoryId: string;
  splits: SplitLine[] | null;
  accountId: string | null;
  /** Where to pay an expense, when that is known. */
  payTo?: PayTo;
};

export type OccurrenceAccounts = { money: AccountOption[]; expense: AccountOption[]; income: AccountOption[] };

/**
 * Records one occurrence of a recurring item: paid (or received) from an account, or left open
 * as a bill or invoice due on its date.
 */
export function OccurrenceDialog({
  target,
  accounts,
  today,
  open,
  onOpenChange,
}: {
  target: OccurrenceTarget;
  accounts: OccurrenceAccounts;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const format = useFormat();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogTitle>{target.name}</DialogTitle>
        <DialogDescription>
          Due {format.date(target.occurrence)} ·{" "}
          <span className="font-medium text-foreground">{format.money(target.amount, target.currency)}</span>
        </DialogDescription>
        {/* Mounted with the dialog, so every time it opens it starts afresh. */}
        <OccurrenceForm target={target} accounts={accounts} today={today} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function OccurrenceForm({
  target,
  accounts,
  today,
  onDone,
}: {
  target: OccurrenceTarget;
  accounts: OccurrenceAccounts;
  today: string;
  onDone: () => void;
}) {
  const format = useFormat();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const expense = target.type === "expense";
  const sameCurrency = accounts.money.filter((a) => a.currency === target.currency);
  const defaultAccount = target.accountId ?? (sameCurrency.length === 1 ? sameCurrency[0].id : "");

  const categories = expense ? accounts.expense : accounts.income;
  // One archived since can't be used again: the form asks for another.
  const open = (id: string) => (categories.some((category) => category.id === id) ? id : "");

  const form = useForm<OccurrenceInput>({
    resolver: zodResolver(occurrenceSchema) as Resolver<OccurrenceInput>,
    defaultValues: {
      recurringId: target.recurringId,
      occurrence: target.occurrence,
      amount: format.input(target.amount),
      currency: target.currency,
      categoryId: target.splits ? "" : open(target.categoryId),
      splits: (target.splits ?? []).map((line) => ({ categoryId: open(line.categoryId), amount: format.input(line.amount) })),
      settled: true,
      accountId: defaultAccount,
      accountAmount: "",
      // Paid on the day it was due, unless that is still ahead.
      date: target.occurrence <= today ? target.occurrence : today,
      // Undecided. Named here, or its switch would count as a change nobody made.
      inOpening: undefined,
      updateAmount: false,
    },
  });
  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = form;
  const [settled, accountId, typed, typedCharge] = useWatch({ control, name: ["settled", "accountId", "amount", "accountAmount"] });
  const date = useWatch({ control, name: "date" });
  const account = accounts.money.find((a) => a.id === accountId);
  const converted = settled && account?.currency && account.currency !== target.currency;
  const [categoryId, splits] = useWatch({ control, name: ["categoryId", "splits"] });
  const split = useSplit(form, target.currency);
  const cardFee = useCardFee(form, expense && settled ? account : undefined, categories);
  useDialogForm({ dirty: isDirty || cardFee.on, busy: isSubmitting });

  // Offered only once something really differs from the recurring item.
  const now = cardFee.apply({ amount: typed ?? "", currency: target.currency, categoryId, splits });
  const units = parseAmount(now.amount, target.currency);
  const otherAmount = units !== toUnits(target.amount);
  const differs = units !== null && units > 0n && (otherAmount || !sameParts(now, target, target.currency));

  async function onSubmit(values: OccurrenceInput) {
    setServerError(undefined);
    const result = await recordOccurrence(cardFee.apply(values));
    if (!result.ok) return setServerError(result.error);
    toast.success(values.settled ? (expense ? "Marked as paid" : "Marked as received") : expense ? "Bill added" : "Invoice added");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
      <TextField
        label={`Amount (${target.currency})`}
        inputMode="decimal"
        autoComplete="off"
        description={format.amountHint(typed, target.currency) ?? "Change it when this one differs"}
        error={errors.amount?.message}
        {...register("amount", { onChange: split.rebalance })}
      />
      <SplitField split={split} categories={categories} />
      <div className="rounded-lg border border-border p-4">
        <SwitchField
          control={control}
          name="settled"
          label={expense ? "Already paid" : "Already received"}
          description={
            settled
              ? expense
                ? "Recorded as paid from one of your accounts."
                : "Recorded as received in one of your accounts."
              : `Kept as an open ${expense ? "bill" : "invoice"} due ${format.date(target.occurrence)}.`
          }
        />
        {settled && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <AccountField
              control={control}
              name="accountId"
              label={expense ? "Paid from" : "Received in"}
              accounts={accounts.money}
            />
            <IsoDateField control={control} name="date" label={expense ? "Paid on" : "Received on"} max={today} />
            {converted && (
              <TextField
                label={`${expense ? "Charged" : "Credited"} in ${account.currency}`}
                inputMode="decimal"
                autoComplete="off"
                className="sm:col-span-2"
                description={format.amountHint(typedCharge, account.currency!) ?? (cardFee.on ? "Without the card fee" : undefined)}
                error={errors.accountAmount?.message}
                {...register("accountAmount")}
              />
            )}
          </div>
        )}
        {settled && expense && target.payTo && (
          <div className="mt-4">
            <PayToLine {...target.payTo} />
          </div>
        )}
        {cardFee.fee && (
          <div className="mt-4 border-t border-border pt-4">
            {/* A card that charges this once will do so again: ticked, but there to see and untick. */}
            <CardFeeSwitch card={cardFee} onChange={(on) => setValue("updateAmount", on)} />
          </div>
        )}
      </div>
      {differs && (
        <CheckboxField
          control={control}
          name="updateAmount"
          label={otherAmount ? `Use ${format.money(units, target.currency)} from now on` : "Use these categories from now on"}
          description={
            otherAmount
              ? `The recurring amount is ${format.money(target.amount, target.currency)}. Without the tick, only this one differs.`
              : "Without the tick, only this one differs."
          }
        />
      )}
      {settled && <OpeningBalanceField control={control} name="inOpening" accounts={[account]} date={date} />}
      <FormError message={serverError} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="outline" onClick={onDone} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : settled ? (expense ? "Mark as paid" : "Mark as received") : "Add as open item"}
        </Button>
      </DialogFooter>
    </form>
  );
}
