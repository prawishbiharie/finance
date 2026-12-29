"use client";

import { Radio as BaseRadio } from "@base-ui/react/radio";
import { RadioGroup as BaseRadioGroup } from "@base-ui/react/radio-group";

import { cn, type UIProps } from "@/lib/utils";
import { DotIcon } from "./icons";
import { focusRing } from "./styles";

export function RadioGroup({
  className,
  ...props
}: UIProps<typeof BaseRadioGroup>) {
  return (
    <BaseRadioGroup
      className={cn("flex flex-col items-start gap-2", className)}
      {...props}
    />
  );
}

export function Radio({ className, ...props }: UIProps<typeof BaseRadio.Root>) {
  return (
    <BaseRadio.Root
      className={cn(
        "flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full border border-input bg-transparent transition-colors data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50",
        focusRing,
        className,
      )}
      {...props}
    >
      <BaseRadio.Indicator className="flex text-[10px] data-unchecked:hidden">
        <DotIcon />
      </BaseRadio.Indicator>
    </BaseRadio.Root>
  );
}
