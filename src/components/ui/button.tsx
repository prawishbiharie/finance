"use client";

import { Button as BaseButton } from "@base-ui/react/button";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { isValidElement } from "react";

import { cn, type UIProps } from "@/lib/utils";
import { focusRing } from "./styles";

export const buttonVariants = cva(
  `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 ${focusRing}`,
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary: "bg-muted text-foreground hover:bg-muted/70",
        outline: "border border-input bg-background hover:bg-accent",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        destructive: "bg-destructive text-white hover:bg-destructive/90",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3",
        md: "h-9 px-4",
        lg: "h-10 px-6",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
);

export type ButtonProps = UIProps<typeof BaseButton> &
  VariantProps<typeof buttonVariants>;

/**
 * A button. With `render={<Link href=… />}` (or any element with an `href`) it is a link that
 * looks like a button: Base UI's button semantics (`role="button"`, Space to activate) are
 * wrong for a link, so the element is only styled and keeps being a link. Any other non-button
 * element in `render` (a `<span>`, a `<div>`) needs `nativeButton={false}`.
 */
export function Button({
  className,
  variant,
  size,
  render,
  nativeButton,
  focusableWhenDisabled,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (isValidElement<{ href?: unknown }>(render) && render.props.href != null) {
    return <LinkButton render={render} className={classes} {...props} />;
  }
  return (
    <BaseButton
      className={classes}
      render={render}
      nativeButton={nativeButton}
      focusableWhenDisabled={focusableWhenDisabled}
      {...props}
    />
  );
}

function LinkButton({
  render,
  ref,
  ...props
}: Omit<ButtonProps, "variant" | "size" | "nativeButton" | "focusableWhenDisabled"> & { render: React.ReactElement }) {
  return useRender({ render, ref: ref as React.Ref<HTMLElement>, props: props as Record<string, unknown> });
}
