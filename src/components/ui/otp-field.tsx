"use client";

import { OTPField as BaseOTPField } from "@base-ui/react/otp-field";

import { cn, type UIProps } from "@/lib/utils";
import { fieldBase } from "./styles";

export function OTPField({
  className,
  ...props
}: UIProps<typeof BaseOTPField.Root>) {
  return (
    <BaseOTPField.Root
      className={cn("flex items-center gap-2", className)}
      {...props}
    />
  );
}

export function OTPInput({
  className,
  ...props
}: UIProps<typeof BaseOTPField.Input>) {
  return (
    <BaseOTPField.Input
      className={cn(fieldBase, "size-10 px-0 text-center text-base", className)}
      {...props}
    />
  );
}

export function OTPSeparator({
  className,
  ...props
}: UIProps<typeof BaseOTPField.Separator>) {
  return (
    <BaseOTPField.Separator
      className={cn("h-px w-2 bg-border", className)}
      {...props}
    />
  );
}
