"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, type Resolver } from "react-hook-form";

import { FormError } from "@/components/form/fields";
import { CurrencyField } from "@/components/form/money-fields";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { currencySchema, type SettingsInput } from "@/lib/schemas";
import { previewBaseCurrency, updateBaseCurrency } from "@/server/actions";

type Values = Pick<SettingsInput, "baseCurrency">;

const count = (n: number, one: string) => (n ? [`${n} ${n === 1 ? one : `${one}s`}`] : []);
const listed = new Intl.ListFormat("en", { type: "conjunction" });

/** The currency totals are shown in. Asks first when changing it converts budgets or rule amounts. */
export function BaseCurrencyForm({ baseCurrency }: Values) {
  const format = useFormat();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const [asking, setAsking] = useState<{ values: Values; description: string } | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting, isDirty },
  } = useForm<Values>({ resolver: zodResolver(currencySchema) as Resolver<Values>, defaultValues: { baseCurrency } });

  async function save(values: Values) {
    const result = await updateBaseCurrency(values);
    if (!result.ok) return setServerError(result.error);
    toast.success(`Totals are now in ${values.baseCurrency}`);
    reset(values);
  }

  async function onSubmit(values: Values) {
    setServerError(undefined);
    const preview = await previewBaseCurrency(values);
    if (!preview.ok) return setServerError(preview.error);
    const change = preview.data;
    if (!change) return save(values);
    const to = values.baseCurrency;
    const kept = listed.format([...count(change.budgets, "monthly budget"), ...count(change.rules, "rule amount")]);
    setAsking({
      values,
      description: [
        `Totals are shown in ${to} from now on.`,
        change.rate !== undefined && `Your ${kept} in ${change.from} will be converted at 1 ${change.from} = ${format.rate(change.rate)} ${to}.`,
        change.ownRates.length > 0 &&
          `The rates you set yourself (${listed.format(change.ownRates)}) are into ${change.from}, so totals go by the published rates until you set your own for ${to}.`,
        "Accounts and transactions keep their own currency.",
      ]
        .filter(Boolean)
        .join(" "),
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <CurrencyField
        control={control}
        name="baseCurrency"
        label="Base currency"
        description="Totals across currencies are converted into this one."
        preferred={["EUR", "USD", "GBP"]}
      />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting || !isDirty} className="w-full">
        {isSubmitting ? "Checking…" : "Change base currency"}
      </Button>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={`Change the base currency to ${asking?.values.baseCurrency}?`}
        description={asking?.description}
        confirmLabel="Change currency"
        onConfirm={() => save(asking!.values)}
      />
    </form>
  );
}
