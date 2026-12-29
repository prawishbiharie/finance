"use client";

import { Avatar as BaseAvatar } from "@base-ui/react/avatar";

import { cn, type UIProps } from "@/lib/utils";

export function Avatar({ className, ...props }: UIProps<typeof BaseAvatar.Root>) {
  return (
    <BaseAvatar.Root
      className={cn(
        "relative inline-flex size-9 shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-muted align-middle text-sm font-medium",
        className,
      )}
      {...props}
    />
  );
}

export function AvatarImage({
  className,
  ...props
}: UIProps<typeof BaseAvatar.Image>) {
  return (
    <BaseAvatar.Image
      className={cn("size-full object-cover", className)}
      {...props}
    />
  );
}

export function AvatarFallback({
  className,
  ...props
}: UIProps<typeof BaseAvatar.Fallback>) {
  return (
    <BaseAvatar.Fallback
      className={cn("flex size-full items-center justify-center", className)}
      {...props}
    />
  );
}
