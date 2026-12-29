"use client";

import { Slider as BaseSlider } from "@base-ui/react/slider";

import { cn, type UIProps } from "@/lib/utils";
import { focusRing } from "./styles";

/** Renders one thumb per value; pass an array `defaultValue`/`value` for range sliders. */
export function Slider({
  className,
  ...props
}: UIProps<typeof BaseSlider.Root>) {
  const values = props.value ?? props.defaultValue;
  const thumbCount = Array.isArray(values) ? values.length : 1;

  return (
    <BaseSlider.Root className={cn("w-full", className)} {...props}>
      <BaseSlider.Control className="flex h-5 w-full touch-none items-center select-none">
        <BaseSlider.Track className="relative h-1.5 w-full rounded-full bg-muted">
          <BaseSlider.Indicator className="rounded-full bg-primary" />
          {Array.from({ length: thumbCount }, (_, index) => (
            <BaseSlider.Thumb
              key={index}
              index={thumbCount > 1 ? index : undefined}
              className={cn(
                "size-4 rounded-full border border-primary bg-background shadow-sm transition-shadow data-dragging:shadow-md data-disabled:opacity-50",
                focusRing,
              )}
            />
          ))}
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}

export function SliderLabel({
  className,
  ...props
}: UIProps<typeof BaseSlider.Label>) {
  return (
    <BaseSlider.Label className={cn("text-sm font-medium", className)} {...props} />
  );
}

export function SliderValue({
  className,
  ...props
}: UIProps<typeof BaseSlider.Value>) {
  return (
    <BaseSlider.Value
      className={cn("text-sm text-muted-foreground tabular-nums", className)}
      {...props}
    />
  );
}
