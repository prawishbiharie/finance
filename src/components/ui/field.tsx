"use client";

import { Field as BaseField } from "@base-ui/react/field";
import { Fieldset as BaseFieldset } from "@base-ui/react/fieldset";
import { Form as BaseForm } from "@base-ui/react/form";

import { cn, type UIProps } from "@/lib/utils";
import { fieldBase } from "./styles";

export function Form({ className, ...props }: UIProps<typeof BaseForm>) {
  return (
    <BaseForm className={cn("flex w-full flex-col gap-4", className)} {...props} />
  );
}

export function Field({ className, ...props }: UIProps<typeof BaseField.Root>) {
  return (
    <BaseField.Root
      className={cn("flex flex-col items-start gap-1.5", className)}
      {...props}
    />
  );
}

export function FieldLabel({
  className,
  ...props
}: UIProps<typeof BaseField.Label>) {
  return (
    <BaseField.Label
      className={cn("text-sm font-medium leading-none", className)}
      {...props}
    />
  );
}

export function FieldControl({
  className,
  ...props
}: UIProps<typeof BaseField.Control>) {
  return (
    <BaseField.Control
      className={cn(fieldBase, "h-9", className)}
      {...props}
    />
  );
}

export function FieldDescription({
  className,
  ...props
}: UIProps<typeof BaseField.Description>) {
  return (
    <BaseField.Description
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

export function FieldError({
  className,
  ...props
}: UIProps<typeof BaseField.Error>) {
  return (
    <BaseField.Error
      className={cn("text-xs text-destructive", className)}
      {...props}
    />
  );
}

export const FieldItem = BaseField.Item;
export const FieldValidity = BaseField.Validity;

export function Fieldset({
  className,
  ...props
}: UIProps<typeof BaseFieldset.Root>) {
  return (
    <BaseFieldset.Root
      className={cn("flex flex-col gap-3", className)}
      {...props}
    />
  );
}

export function FieldsetLegend({
  className,
  ...props
}: UIProps<typeof BaseFieldset.Legend>) {
  return (
    <BaseFieldset.Legend
      className={cn("text-sm font-semibold", className)}
      {...props}
    />
  );
}
