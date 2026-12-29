"use client";

import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { CheckboxGroup as BaseCheckboxGroup } from "@base-ui/react/checkbox-group";

import { cn, type UIProps } from "@/lib/utils";
import { CheckIcon, MinusIcon } from "./icons";
import { focusRing } from "./styles";

export function Checkbox({
  className,
  ...props
}: UIProps<typeof BaseCheckbox.Root>) {
  return (
    <BaseCheckbox.Root
      className={cn(
        "flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-input bg-transparent transition-colors data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50",
        focusRing,
        className,
      )}
      {...props}
    >
      <BaseCheckbox.Indicator className="flex text-xs data-unchecked:hidden">
        {props.indeterminate ? <MinusIcon /> : <CheckIcon />}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}

export function CheckboxGroup({
  className,
  ...props
}: UIProps<typeof BaseCheckboxGroup>) {
  return (
    <BaseCheckboxGroup
      className={cn("flex flex-col items-start gap-2", className)}
      {...props}
    />
  );
}
