"use client";

import { useState } from "react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompleteTrigger,
} from "@/components/ui/combobox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/**
 * A dropdown of known values, e.g. banks, that also takes a new one: pick from the list, or
 * type to narrow it down or to add a name that isn't there yet.
 */
export function SuggestField<T extends FieldValues>({
  control,
  name,
  label,
  options,
  placeholder,
  autoFocus,
  className,
}: {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  options: string[];
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const value: string = field.value ?? "";
        const typed = value.trim().toLowerCase();
        // A name already picked shows the whole list again, so another can be chosen.
        const matches = !typing && options.some((option) => option.toLowerCase() === typed)
          ? options
          : options.filter((option) => option.toLowerCase().includes(typed));
        return (
          <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
            <FieldLabel>{label}</FieldLabel>
            <Autocomplete
              items={matches}
              filter={null}
              value={value}
              onValueChange={(next: string, details) => {
                setTyping(details.reason === "input-change");
                field.onChange(next);
              }}
              open={open}
              onOpenChange={setOpen}
              openOnInputClick
            >
              <div className="relative w-full">
                <AutocompleteInput
                  ref={field.ref}
                  onBlur={field.onBlur}
                  onKeyDown={(event) => {
                    // Takes the name as typed; only a next Enter saves the form.
                    if (event.key !== "Enter" || !open || options.length === 0 || event.currentTarget.hasAttribute("aria-activedescendant")) return;
                    event.preventDefault();
                    setOpen(false);
                  }}
                  placeholder={placeholder ?? (options.length ? "Choose or type a new one" : "Type a name")}
                  autoFocus={autoFocus}
                  autoComplete="off"
                  data-1p-ignore
                  data-lpignore="true"
                  data-bwignore
                  className="w-full pr-9"
                />
                {options.length > 0 && <AutocompleteTrigger aria-label={`Show ${label.toLowerCase()} list`} />}
              </div>
              {options.length > 0 && (
                <AutocompleteContent>
                  <AutocompleteEmpty>“{value.trim()}” will be added as a new one.</AutocompleteEmpty>
                  <AutocompleteList>
                    {(option: string) => (
                      <AutocompleteItem key={option} value={option}>
                        {option}
                      </AutocompleteItem>
                    )}
                  </AutocompleteList>
                </AutocompleteContent>
              )}
            </Autocomplete>
            <FieldError match={!!fieldState.error}>{fieldState.error?.message}</FieldError>
          </Field>
        );
      }}
    />
  );
}
