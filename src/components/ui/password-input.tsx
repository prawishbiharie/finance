"use client";

import { PasswordFieldPreview as BasePasswordField } from "@base-ui/react/password-field";

import { cn, type UIProps } from "@/lib/utils";
import { EyeIcon, EyeOffIcon } from "./icons";
import { fieldBase } from "./styles";

type PasswordInputProps = UIProps<typeof BasePasswordField.Input> & {
  disabled?: boolean;
};

/**
 * Password input with a show/hide toggle. Takes the same props as `Input` (including
 * react-hook-form's `register`) and works inside a Field; use `PasswordField` from
 * `@/components/form/fields` for a labelled form field.
 */
export function PasswordInput({ className, disabled, ...props }: PasswordInputProps) {
  return (
    <BasePasswordField.Root disabled={disabled}>
      <BasePasswordField.Group className={cn("relative w-full", className)}>
        <BasePasswordField.Input className={cn(fieldBase, "h-9 pr-10")} {...props} />
        <BasePasswordField.Toggle
          aria-label="Toggle password visibility"
          className="absolute inset-y-0 right-1 flex w-8 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <BasePasswordField.ToggleIndicator match="off">
            <EyeIcon />
          </BasePasswordField.ToggleIndicator>
          <BasePasswordField.ToggleIndicator match="on">
            <EyeOffIcon />
          </BasePasswordField.ToggleIndicator>
        </BasePasswordField.Toggle>
      </BasePasswordField.Group>
    </BasePasswordField.Root>
  );
}
