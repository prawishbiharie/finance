"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";

import { CardFeeSwitch, useCardFee } from "@/components/form/card-fee-switch";
import { PayeeField } from "@/components/form/payee-field";
import { FormError, SelectField, TextField } from "@/components/form/fields";
import { AccountField, CurrencyField, IsoDateField, type AccountOption } from "@/components/form/money-fields";
import { SplitField, useSplit } from "@/components/form/split-field";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChoiceCards, type ChoiceCardItem } from "@/components/ui/choice-cards";
import { dialogActions } from "@/components/form/dialog-actions";
import { useDialogForm } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import type { PayeeChoice } from "@/lib/payees";
import { frequencyOptions } from "@/lib/recurring";
import { recurringSchema, type RecurringInput } from "@/lib/schemas";
import { saveRecurring } from "@/server/actions";

const types: ChoiceCardItem<RecurringInput["type"]>[] = [
  { value: "expense", label: "Expense", icon: ArrowUpRight },
  { value: "income", label: "Income", icon: ArrowDownLeft },
];

/** The fields on a card on a page; bare in a dialog, which is a card already. */
function Fields({ inDialog, children }: { inDialog?: boolean; children: React.ReactNode }) {
  if (inDialog) return <div className="flex flex-col gap-5">{children}</div>;
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 pt-5">{children}</CardContent>
    </Card>
  );
}

/** Create or edit a bill, subscription or income that repeats. */
export function RecurringForm({
  recurringId,
  defaults,
  accounts,
  currencies,
  payees,
  inDialog,
}: {
  /** Shown in a dialog: no card of its own, and buttons pinned to the dialog's bottom. */
  inDialog?: boolean;
  recurringId?: string;
  defaults: RecurringInput;
  accounts: { money: AccountOption[]; expense: AccountOption[]; income: AccountOption[] };
  currencies: string[];
  payees: PayeeChoice[];
}) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();

  const form = useForm<RecurringInput>({
    resolver: zodResolver(recurringSchema) as Resolver<RecurringInput>,
    defaultValues: defaults,
  });
  const {
    control,
    register,
    handleSubmit,
    setValue,
    getFieldState,
    formState: { errors, isSubmitting, isDirty },
  } = form;
  const [type, amount, currency, accountId] = useWatch({ control, name: ["type", "amount", "currency", "accountId"] });
  const expense = type === "expense";
  const categories = expense ? accounts.expense : accounts.income;
  const split = useSplit(form, currency);
  const cardFee = useCardFee(form, expense ? accounts.money.find((a) => a.id === accountId) : undefined, categories);
  useDialogForm({ dirty: isDirty || cardFee.on, busy: isSubmitting });

  async function onSubmit(values: RecurringInput) {
    setServerError(undefined);
    const result = await saveRecurring(cardFee.apply(values), recurringId);
    if (!result.ok) return setServerError(result.error);
    toast.success(recurringId ? "Changes saved" : `${values.name} added`);
    if (inDialog) router.replace(`/recurring/${result.data}`);
    else router.push(`/recurring/${result.data}`);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <ChoiceCards
            label="Type"
            items={types}
            value={field.value}
            onValueChange={(value) => {
              // Categories belong to one type: a different type starts with none picked.
              field.onChange(value);
              split.clear();
            }}
            className="grid-cols-2 sm:max-w-xs"
          />
        )}
      />

      <Fields inDialog={inDialog}>
          <div className="grid gap-4 sm:grid-cols-2">
            <PayeeField
              label={expense ? "Paid to" : "Received from"}
              control={control}
              name="name"
              payees={payees}
              required
              autoFocus={!recurringId}
            />
            <TextField
              label="Description (optional)"
              placeholder={expense ? "Rent, streaming subscription" : "Salary"}
              autoComplete="off"
              error={errors.description?.message}
              {...register("description")}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
            <TextField
              label="Amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder={format.decimal("0.00")}
              description={format.amountHint(amount, currency) ?? "What it usually is; you can change it each time"}
              error={errors.amount?.message}
              {...register("amount", { onChange: split.rebalance })}
            />
            <CurrencyField control={control} name="currency" label="Currency" preferred={currencies} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField control={control} name="frequency" label="How often" items={frequencyOptions} />
            <IsoDateField
              control={control}
              name="nextDate"
              label="Next due"
              description="Later ones follow from this date"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className={cn(split.active && "sm:col-span-2")}>
              <SplitField split={split} categories={categories} />
            </div>
            <AccountField
              control={control}
              name="accountId"
              label={expense ? "Usually paid from (optional)" : "Usually received in (optional)"}
              accounts={accounts.money}
              placeholder="Ask each time"
              onValueChange={(picked) => {
                if (picked?.currency && !getFieldState("currency").isDirty) setValue("currency", picked.currency);
              }}
            />
          </div>
          {cardFee.fee && (
            <div className="rounded-lg border border-border p-4">
              <CardFeeSwitch card={cardFee} />
            </div>
          )}

          <IsoDateField
            control={control}
            name="endDate"
            label="Ends (optional)"
            placeholder="No end date"
            description="For a loan or a contract that stops; leave empty to keep it going"
            className="sm:max-w-[calc(50%-0.5rem)]"
          />

          <FormError message={serverError} />
          <div className={cn("flex flex-wrap justify-end gap-2", inDialog && dialogActions)}>
            <Button
              variant="outline"
              render={<Link href={recurringId ? `/recurring/${recurringId}` : "/recurring"} replace={inDialog} scroll={false} />}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : recurringId ? "Save changes" : "Add recurring"}
            </Button>
          </div>
      </Fields>
    </form>
  );
}
