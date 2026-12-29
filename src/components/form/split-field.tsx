"use client";

import { Check, Plus, Split, X } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useFormState, useWatch, type FieldValues, type UseFormReturn } from "react-hook-form";

import { TextField } from "@/components/form/fields";
import { AccountField, type AccountOption } from "@/components/form/money-fields";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { parseAmount } from "@/lib/money";
import type { SplitLine } from "@/lib/splits";
import { cn } from "@/lib/utils";

/** What a form with this field holds, next to its own values. */
type SplitForm = { amount: string; categoryId?: string; splits?: SplitLine[] };

/** Sum of the amounts typed so far; unreadable ones count as zero. */
function sumOf(lines: { amount?: string }[] | undefined, currency: string | undefined) {
  return (lines ?? []).reduce((total, line) => total + (parseAmount(line.amount ?? "", currency) ?? 0n), 0n);
}

/**
 * The amount over two or more categories (`splits`), or all of it on one (`categoryId`). The first
 * line takes whatever the others leave of the amount, until it is typed in itself. The form calls
 * `rebalance` when its amount changes.
 */
export function useSplit<T extends FieldValues>(from: UseFormReturn<T>, currency: string) {
  const format = useFormat();
  // Each form with this field keeps these three values, whatever else it holds.
  const form = from as unknown as UseFormReturn<SplitForm>;
  const { control, getValues, setValue } = form;
  const { isSubmitted } = useFormState({ control });
  const lines = useFieldArray({ control, name: "splits" });
  const [amount, splits] = useWatch({ control, name: ["amount", "splits"] });
  const [firstTyped, setFirstTyped] = useState(false);

  const total = parseAmount(amount ?? "", currency);
  const unassigned = total === null ? null : total - sumOf(splits, currency);

  function rebalance() {
    const current = getValues("splits") ?? [];
    const whole = parseAmount(getValues("amount") ?? "", currency);
    if (firstTyped || current.length < 2 || whole === null) return;
    const rest = whole - sumOf(current.slice(1), currency);
    setValue("splits.0.amount", rest > 0n ? format.input(rest) : "", { shouldValidate: isSubmitted });
  }

  function start() {
    const whole = parseAmount(getValues("amount") ?? "", currency);
    lines.replace([
      { categoryId: getValues("categoryId") ?? "", amount: whole && whole > 0n ? format.input(whole) : "" },
      { categoryId: "", amount: "" },
    ]);
    setValue("categoryId", "");
    setFirstTyped(false);
  }

  function end(keep: number) {
    const kept = getValues(`splits.${keep}.categoryId`) ?? "";
    lines.replace([]);
    setValue("categoryId", kept, { shouldValidate: isSubmitted });
  }

  function removeLine(index: number) {
    if (lines.fields.length <= 2) return end(index === 0 ? 1 : 0);
    lines.remove(index);
    // The line that now comes first was typed in by hand: keep it as it is.
    if (index === 0) setFirstTyped(true);
    else rebalance();
  }

  function addLine() {
    lines.append({ categoryId: "", amount: unassigned && unassigned > 0n ? format.input(unassigned) : "" });
  }

  return {
    form,
    currency,
    fields: lines.fields,
    /** Whether it is split now. */
    active: lines.fields.length > 0,
    total,
    unassigned,
    rebalance,
    start,
    end,
    removeLine,
    addLine,
    typeFirst: () => setFirstTyped(true),
    /** Back to one category, with none chosen. */
    clear: () => {
      lines.replace([]);
      setValue("categoryId", "");
    },
    /** For a form that starts over. */
    reset: () => setFirstTyped(false),
  };
}

/** The category, or the lines it is split over. */
export function SplitField({ split, categories, description }: { split: ReturnType<typeof useSplit>; categories: AccountOption[]; description?: string }) {
  const format = useFormat();
  const { form, currency, fields, active, total, unassigned, rebalance, start, end, removeLine, addLine, typeFirst } = split;
  const { control, register } = form;
  const { errors } = useFormState({ control });
  const splitError = errors.splits?.root?.message ?? errors.splits?.message;

  if (!active) {
    return (
      <div className="flex flex-col gap-1">
        <AccountField control={control} name="categoryId" label="Category" accounts={categories} description={description} />
        <Button type="button" variant="link" size="sm" onClick={start} className="h-auto self-start px-0 py-1 text-muted-foreground hover:text-foreground">
          <Split className="size-3.5" /> Split over categories
        </Button>
      </div>
    );
  }

  return (
    <div role="group" aria-labelledby="split-title" className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span id="split-title" className="text-sm font-medium">
          Split over categories
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => end(0)}>
          Remove split
        </Button>
      </div>
      {fields.map((field, index) => (
        <div key={field.id} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-start gap-1.5 sm:grid-cols-[minmax(0,1fr)_7.5rem_auto] sm:gap-2">
          <AccountField
            control={control}
            name={`splits.${index}.categoryId`}
            label={index === 0 ? "Category" : `Category ${index + 1}`}
            accounts={categories}
            className={index > 0 ? "[&_label]:sr-only" : undefined}
          />
          <TextField
            label={index === 0 ? "Amount" : `Amount ${index + 1}`}
            inputMode="decimal"
            autoComplete="off"
            placeholder={format.decimal("0.00")}
            className={index > 0 ? "[&_label]:sr-only" : undefined}
            error={errors.splits?.[index]?.amount?.message}
            {...register(`splits.${index}.amount`, { onChange: index === 0 ? typeFirst : rebalance })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove line ${index + 1}`}
            onClick={() => removeLine(index)}
            className={cn("text-muted-foreground max-sm:w-7", index === 0 && "mt-5")}
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addLine} disabled={fields.length >= 20}>
          <Plus className="size-4" /> Add line
        </Button>
        {unassigned !== null && (
          <p
            aria-live="polite"
            className={cn(
              "flex items-center gap-1 text-sm tabular-nums",
              unassigned === 0n ? "text-success" : unassigned < 0n ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {unassigned === 0n ? (
              <>
                <Check className="size-4" aria-hidden="true" /> Adds up to {format.money(total!, currency)}
              </>
            ) : unassigned > 0n ? (
              `${format.money(unassigned, currency)} left to assign`
            ) : (
              `${format.money(-unassigned, currency)} more than the amount`
            )}
          </p>
        )}
      </div>
      {splitError && (
        <p role="alert" className="text-xs text-destructive">
          {splitError}
        </p>
      )}
    </div>
  );
}
