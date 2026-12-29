"use client";

import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";

import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldControl, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * Labelled form fields for react-hook-form, built on Base UI's Field (label, description,
 * error and aria wiring included).
 *
 * Native inputs take `register`:
 *   `<TextField label="Email" type="email" error={errors.email?.message} {...register("email")} />`
 * Custom controls take `control`; their errors are read from the form state:
 *   `<SelectField control={control} name="plan" label="Plan" items={[{ label: "Free", value: "free" }]} />`
 *
 * `DatePickerField` holds a `Date`. The finance forms use `IsoDateField` from `money-fields.tsx`
 * instead, which holds an ISO string ("2026-12-22") as the ledger stores dates; currencies and
 * accounts are there too.
 */

/* -------------------------- Shared pieces -------------------------- */

function reveal(node: HTMLElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}

/**
 * Form-level error (e.g. from the server), shown above the submit button. In a long dialog that
 * spot can be out of sight, so it scrolls into view; the margin keeps it clear of the buttons.
 */
export function FormError({ message, className }: { message?: string; className?: string }) {
  if (!message) return null;
  return (
    <p key={message} ref={reveal} role="alert" className={cn("scroll-my-24 text-sm text-destructive", className)}>
      {message}
    </p>
  );
}

function Footer({ description, error }: { description?: string; error?: string }) {
  return (
    <>
      {description && !error && <FieldDescription>{description}</FieldDescription>}
      <FieldError match={!!error}>{error}</FieldError>
    </>
  );
}

/* --------------------- Native inputs (register) --------------------- */

type RegisteredFieldProps = {
  name: string;
  label: string;
  description?: string;
  /** Error message, usually `formState.errors.<name>?.message`. */
  error?: string;
  className?: string;
};

/** Asks password managers to leave a field alone; they ignore `autocomplete="off"`. */
const noPasswordManager = { "data-1p-ignore": true, "data-lpignore": "true", "data-bwignore": true };

/** Single-line text input. */
export function TextField({
  name,
  label,
  description,
  error,
  className,
  ...inputProps
}: RegisteredFieldProps & Omit<React.ComponentProps<typeof FieldControl>, "name" | "className">) {
  return (
    <Field name={name} invalid={!!error} className={cn("w-full", className)}>
      <FieldLabel>{label}</FieldLabel>
      <FieldControl {...(inputProps.autoComplete === "off" ? noPasswordManager : undefined)} {...inputProps} />
      <Footer description={description} error={error} />
    </Field>
  );
}

/** Password input with a show/hide toggle. Set `autoComplete="new-password"` on sign-up and change forms. */
export function PasswordField({
  name,
  label,
  description,
  error,
  className,
  ...inputProps
}: RegisteredFieldProps & Omit<React.ComponentProps<typeof PasswordInput>, "name" | "className">) {
  return (
    <Field name={name} invalid={!!error} className={cn("w-full", className)}>
      <FieldLabel>{label}</FieldLabel>
      <PasswordInput {...inputProps} />
      <Footer description={description} error={error} />
    </Field>
  );
}

/** Multi-line text input. */
export function TextareaField({
  name,
  label,
  description,
  error,
  className,
  ...textareaProps
}: RegisteredFieldProps & Omit<React.ComponentProps<"textarea">, "name" | "className">) {
  return (
    <Field name={name} invalid={!!error} className={cn("w-full", className)}>
      <FieldLabel>{label}</FieldLabel>
      <FieldControl render={<Textarea {...textareaProps} />} />
      <Footer description={description} error={error} />
    </Field>
  );
}

/* -------------------- Custom controls (control) --------------------- */

type FieldProps<T extends FieldValues> = {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  description?: string;
  className?: string;
};

export function SelectField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  items,
  placeholder = "Select…",
  onPick,
}: FieldProps<T> & { items: { label: string; value: string }[]; placeholder?: string; onPick?: (value: string) => void }) {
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
              onPick?.(value ?? "");
            }}
          >
            <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full">
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}

export function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
}: FieldProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <FieldLabel className="flex items-center gap-2 font-normal">
            <Checkbox
              ref={field.ref}
              checked={!!field.value}
              onCheckedChange={field.onChange}
              onBlur={field.onBlur}
            />
            {label}
          </FieldLabel>
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}

export function SwitchField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
}: FieldProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <div className="flex w-full items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <FieldLabel>{label}</FieldLabel>
              {description && <FieldDescription>{description}</FieldDescription>}
            </div>
            <Switch
              ref={field.ref}
              checked={!!field.value}
              onCheckedChange={field.onChange}
              onBlur={field.onBlur}
            />
          </div>
          <FieldError match={!!fieldState.error}>{fieldState.error?.message}</FieldError>
        </Field>
      )}
    />
  );
}

export function RadioGroupField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  items,
}: FieldProps<T> & { items: { label: string; value: string }[] }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <FieldLabel>{label}</FieldLabel>
          <RadioGroup value={field.value ?? ""} onValueChange={field.onChange}>
            {items.map((item) => (
              <label key={item.value} className="flex items-center gap-2 text-sm">
                <Radio value={item.value} /> {item.label}
              </label>
            ))}
          </RadioGroup>
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}

export function SliderField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  min = 0,
  max = 100,
  step = 1,
}: FieldProps<T> & { min?: number; max?: number; step?: number }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <div className="flex w-full items-center justify-between">
            <FieldLabel>{label}</FieldLabel>
            <span className="text-sm text-muted-foreground tabular-nums">{String(field.value ?? min)}</span>
          </div>
          <Slider
            min={min}
            max={max}
            step={step}
            aria-label={label}
            value={field.value ?? min}
            onValueChange={(value) => field.onChange(Array.isArray(value) ? value[0] : value)}
            onValueCommitted={() => field.onBlur()}
          />
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}

export function DatePickerField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  className,
  placeholder,
}: FieldProps<T> & { placeholder?: string }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field name={name} invalid={fieldState.invalid} className={cn("w-full", className)}>
          <FieldLabel>{label}</FieldLabel>
          <DatePicker
            label={label}
            value={field.value ?? undefined}
            onChange={field.onChange}
            placeholder={placeholder}
            invalid={fieldState.invalid}
          />
          <Footer description={description} error={fieldState.error?.message} />
        </Field>
      )}
    />
  );
}
