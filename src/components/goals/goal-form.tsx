"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { FormError, TextField } from "@/components/form/fields";
import { dialogActions } from "@/components/form/dialog-actions";
import { AccountField, CurrencyField, IsoDateField, type AccountOption } from "@/components/form/money-fields";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { useDialogForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { goalSchema, type GoalInput } from "@/lib/schemas";
import { saveGoal } from "@/server/actions";

/** Create or edit a savings goal, tracked by an account's balance or by hand. */
export function GoalForm({
  goalId,
  defaults,
  accounts,
  currencies,
  inDialog,
}: {
  /** Shown in a dialog: no card of its own, and buttons pinned to the dialog's bottom. */
  inDialog?: boolean;
  goalId?: string;
  defaults: GoalInput;
  /** Accounts that can hold savings (bank, cash, savings, investment). */
  accounts: AccountOption[];
  currencies: string[];
}) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const [tracking, setTracking] = useState<"account" | "manual">(defaults.accountId ? "account" : "manual");

  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<GoalInput>({
    resolver: zodResolver(goalSchema) as Resolver<GoalInput>,
    defaultValues: defaults,
  });
  useDialogForm({ dirty: isDirty, busy: isSubmitting });
  const accountId = useWatch({ control, name: "accountId" });
  const account = accounts.find((a) => a.id === accountId);
  const [currency, savedAmount, targetAmount] = useWatch({ control, name: ["currency", "savedAmount", "targetAmount"] });

  async function onSubmit(values: GoalInput) {
    setServerError(undefined);
    // Without one it would be saved as updated by hand, at nothing.
    if (tracking === "account" && !values.accountId) return setError("accountId", { message: "Choose an account" });
    const input = tracking === "account" ? { ...values, savedAmount: "" } : { ...values, accountId: "" };
    const result = await saveGoal(input, goalId);
    if (!result.ok) return setServerError(result.error);
    toast.success(goalId ? "Goal updated" : "Goal added");
    if (inDialog) router.replace("/goals");
    else router.push("/goals");
  }

  const form = (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
          <TextField
            label="Name"
            placeholder="Emergency fund, holiday, new car"
            autoComplete="off"
            autoFocus={!goalId}
            error={errors.name?.message}
            {...register("name")}
          />

          <div className="flex flex-col gap-3">
            <span className="text-sm font-medium">Track progress with</span>
            <ChoiceCards
              label="Track progress with"
              value={tracking}
              onValueChange={(value) => {
                setTracking(value);
                // Out of sight, a mistyped amount would hold up saving without saying so.
                if (value === "account") setValue("savedAmount", defaults.savedAmount);
              }}
              items={[
                { value: "account", label: "An account", description: "Its balance is what you have saved" },
                { value: "manual", label: "An amount I update", description: "For savings spread over accounts" },
              ]}
              className="sm:grid-cols-2"
            />
          </div>

          {tracking === "account" ? (
            <AccountField
              control={control}
              name="accountId"
              label="Account"
              accounts={accounts}
              description={accounts.length === 0 ? "Add a bank, savings or investment account first." : undefined}
              onValueChange={(picked) => picked?.currency && setValue("currency", picked.currency)}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
              <TextField
                label="Saved so far"
                inputMode="decimal"
                autoComplete="off"
                placeholder={format.decimal("0.00")}
                description={format.amountHint(savedAmount, currency)}
                error={errors.savedAmount?.message}
                {...register("savedAmount")}
              />
              <CurrencyField control={control} name="currency" label="Currency" preferred={currencies} />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={`Target${tracking === "account" && account?.currency ? ` (${account.currency})` : ""}`}
              inputMode="decimal"
              autoComplete="off"
              placeholder={format.decimal("0.00")}
              description={format.amountHint(targetAmount, tracking === "account" ? (account?.currency ?? currency) : currency)}
              error={errors.targetAmount?.message}
              {...register("targetAmount")}
            />
            <IsoDateField
              control={control}
              name="targetDate"
              label="Reach it by (optional)"
              placeholder="No date"
              description="Shows how much to save each month"
            />
          </div>

          <FormError message={serverError} />
          <div className={cn("flex flex-wrap justify-end gap-2", inDialog && dialogActions)}>
            <Button variant="outline" render={<Link href="/goals" replace={inDialog} scroll={false} />}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : goalId ? "Save changes" : "Add goal"}
            </Button>
          </div>
        </form>
  );
  if (inDialog) return form;
  return (
    <Card>
      <CardContent className="pt-5">{form}</CardContent>
    </Card>
  );
}
