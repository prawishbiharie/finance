"use client";

import { useMemo } from "react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toDate, toIso } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { currencyOptions } from "@/lib/money";

type FieldProps<T extends FieldValues> = {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  description?: string;
  className?: string;
};

function Footer({ description, error }: { description?: string; error?: string }) {
  return (
    <>
      {description && !error && <FieldDescription>{description}</FieldDescription>}
      <FieldError match={!!error}>{error}</FieldError>
    </>
  );
}

type CurrencyItem = { value: string; label: string };

/** Searchable ISO currency picker ("eur", "euro" and "dollar" all match). `preferred` are listed first. */
export function CurrencyField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  preferred = [],
}: FieldProps<T> & { preferred?: string[] }) {
  const items = useMemo(() => {
    const all = currencyOptions();
    const first = preferred.map((code) => all.find((item) => item.value === code)).filter(Boolean) as CurrencyItem[];
    return [...first, ...all.filter((item) => !preferred.includes(item.value))];
  }, [preferred]);

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <FieldLabel>{label}</FieldLabel>
          <Combobox
            items={items}
            value={items.find((item) => item.value === field.value) ?? null}
            onValueChange={(item: CurrencyItem | null) => field.onChange(item?.value ?? "")}
            autoHighlight
          >
            <ComboboxInput
              ref={field.ref}
              onBlur={field.onBlur}
              placeholder="Search currency"
              clearable={false}
              wrapperClassName="min-w-0"
            />
            <ComboboxContent>
              <ComboboxEmpty>No currency found.</ComboboxEmpty>
              <ComboboxList>
                {(item: CurrencyItem) => (
                  <ComboboxItem key={item.value} value={item}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}

/** Date picker that stores an ISO date string, as the ledger does. */
export function IsoDateField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  placeholder,
  min,
  max,
}: FieldProps<T> & {
  placeholder?: string;
  /** Earliest ISO date that can be picked. */
  min?: string;
  /** Latest ISO date that can be picked. */
  max?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <FieldLabel>{label}</FieldLabel>
          <DatePicker
            label={label}
            value={toDate(field.value)}
            onChange={(date) => field.onChange(toIso(date))}
            placeholder={placeholder}
            invalid={fieldState.invalid}
            min={toDate(min)}
            max={toDate(max)}
            className="min-w-0"
          />
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}

export type AccountOption = {
  id: string;
  name: string;
  currency: string | null;
  icon?: string | null;
  /** The day its opening balance was stated (money accounts that have one). */
  balanceDate?: string | null;
  /** What its card charges on top of a payment, in percent. */
  cardFee?: string | null;
};

/** Account picker; money accounts show their currency. Optional groups ("Bank accounts", …). */
export function AccountField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  accounts,
  placeholder = "Choose…",
  onValueChange,
}: FieldProps<T> & {
  accounts: AccountOption[];
  placeholder?: string;
  onValueChange?: (account: AccountOption | undefined) => void;
}) {
  const items = accounts.map((account) => ({
    value: account.id,
    label: account.currency ? `${account.name} · ${account.currency}` : [account.icon, account.name].filter(Boolean).join(" "),
  }));
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <FieldLabel>{label}</FieldLabel>
          <Select
            items={items}
            value={field.value || null}
            onValueChange={(value) => {
              field.onChange(value ?? "");
              onValueChange?.(accounts.find((account) => account.id === value));
            }}
          >
            <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full min-w-0">
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {items.length === 0 && <SelectGroupLabel>No accounts yet</SelectGroupLabel>}
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}
