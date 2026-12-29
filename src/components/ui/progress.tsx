"use client";

import { Meter as BaseMeter } from "@base-ui/react/meter";
import { Progress as BaseProgress } from "@base-ui/react/progress";

import { cn, type UIProps } from "@/lib/utils";

export function Progress({
  className,
  children,
  ...props
}: UIProps<typeof BaseProgress.Root>) {
  return (
    <BaseProgress.Root className={cn("flex w-full flex-col gap-1.5", className)} {...props}>
      {children}
      <BaseProgress.Track className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <BaseProgress.Indicator className="h-full rounded-full bg-primary transition-[width] duration-300" />
      </BaseProgress.Track>
    </BaseProgress.Root>
  );
}

export function ProgressLabel({
  className,
  ...props
}: UIProps<typeof BaseProgress.Label>) {
  return (
    <BaseProgress.Label className={cn("text-sm font-medium", className)} {...props} />
  );
}

export function ProgressValue({
  className,
  ...props
}: UIProps<typeof BaseProgress.Value>) {
  return (
    <BaseProgress.Value
      className={cn("text-sm text-muted-foreground tabular-nums", className)}
      {...props}
    />
  );
}

export function Meter({
  className,
  children,
  ...props
}: UIProps<typeof BaseMeter.Root>) {
  return (
    <BaseMeter.Root className={cn("flex w-full flex-col gap-1.5", className)} {...props}>
      {children}
      <BaseMeter.Track className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <BaseMeter.Indicator className="h-full rounded-full bg-primary transition-[width] duration-300" />
      </BaseMeter.Track>
    </BaseMeter.Root>
  );
}

export function MeterLabel({
  className,
  ...props
}: UIProps<typeof BaseMeter.Label>) {
  return (
    <BaseMeter.Label className={cn("text-sm font-medium", className)} {...props} />
  );
}

export function MeterValue({
  className,
  ...props
}: UIProps<typeof BaseMeter.Value>) {
  return (
    <BaseMeter.Value
      className={cn("text-sm text-muted-foreground tabular-nums", className)}
      {...props}
    />
  );
}
