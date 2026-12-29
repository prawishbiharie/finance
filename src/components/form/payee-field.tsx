"use client";

import { useState } from "react";
import { useController, type Control, type FieldPath, type FieldValues } from "react-hook-form";

import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, useComboboxFilter } from "@/components/ui/combobox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { payeeCalled, type PayeeChoice } from "@/lib/payees";
import { cn } from "@/lib/utils";

/** A dropdown of the payees there are; typing finds one by any of its names. New ones are added on the Payees page only. */
export function PayeeField<T extends FieldValues>({
  control,
  name,
  label,
  payees,
  required,
  autoFocus,
  className,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  payees: PayeeChoice[];
  /** Leaves out the button that empties it. */
  required?: boolean;
  autoFocus?: boolean;
  className?: string;
}) {
  const {
    field: { ref, value, onChange, onBlur },
    fieldState,
  } = useController({ control, name });
  // What the form opened with can always be kept, even when its payee was removed since.
  const [first] = useState<string>(value ?? "");
  const named = (wanted: string) => (payee: string) => payee.toLowerCase() === wanted.toLowerCase();
  const names = payees.map((payee) => payee.name);
  const items = first && !names.some(named(first)) ? [first, ...names] : names;
  const { contains } = useComboboxFilter();

  return (
    <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
      <FieldLabel>{label}</FieldLabel>
      <Combobox
        items={items}
        value={items.find(named(value ?? "")) ?? null}
        filter={(payee: string, typed) => [payee, ...(payeeCalled(payees, payee)?.aliases ?? [])].some((name) => contains(name, typed))}
        onValueChange={(payee: string | null) => onChange(payee ?? "")}
        autoHighlight
      >
        <ComboboxInput
          ref={ref}
          onBlur={onBlur}
          placeholder="Choose a payee"
          clearable={!required}
          autoFocus={autoFocus}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          wrapperClassName="min-w-0"
        />
        <ComboboxContent>
          <ComboboxEmpty>{items.length ? "No payee found." : "No payees yet."} Add new ones on the Payees page.</ComboboxEmpty>
          <ComboboxList>
            {(payee: string) => (
              <ComboboxItem key={payee} value={payee}>
                {payee}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FieldError match={!!fieldState.error}>{fieldState.error?.message}</FieldError>
    </Field>
  );
}
