"use client";

import { Popover as BasePopover } from "@base-ui/react/popover";
import { PreviewCard as BasePreviewCard } from "@base-ui/react/preview-card";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";

import { cn, type UIProps } from "@/lib/utils";
import { popupBase, positionerBase, type PositionerProps } from "./styles";

/* ----------------------------- Popover ----------------------------- */

export const Popover = BasePopover.Root;
export const PopoverTrigger = BasePopover.Trigger;
export const PopoverClose = BasePopover.Close;

export function PopoverContent({
  className,
  side,
  align,
  sideOffset = 8,
  ...props
}: UIProps<typeof BasePopover.Popup> & PositionerProps) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        className={positionerBase}
      >
        <BasePopover.Popup
          className={cn(popupBase, "w-72 p-4 text-sm", className)}
          {...props}
        />
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}

export function PopoverTitle({
  className,
  ...props
}: UIProps<typeof BasePopover.Title>) {
  return (
    <BasePopover.Title className={cn("font-medium", className)} {...props} />
  );
}

export function PopoverDescription({
  className,
  ...props
}: UIProps<typeof BasePopover.Description>) {
  return (
    <BasePopover.Description
      className={cn("mt-1 text-muted-foreground", className)}
      {...props}
    />
  );
}

/* ----------------------------- Tooltip ----------------------------- */

export const TooltipProvider = BaseTooltip.Provider;
export const Tooltip = BaseTooltip.Root;
export const TooltipTrigger = BaseTooltip.Trigger;

export function TooltipContent({
  className,
  side,
  align,
  sideOffset = 6,
  ...props
}: UIProps<typeof BaseTooltip.Popup> & PositionerProps) {
  return (
    <BaseTooltip.Portal>
      <BaseTooltip.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        className={positionerBase}
      >
        <BaseTooltip.Popup
          className={cn(
            popupBase,
            "bg-primary px-2 py-1 text-xs text-primary-foreground",
            className,
          )}
          {...props}
        />
      </BaseTooltip.Positioner>
    </BaseTooltip.Portal>
  );
}

/* --------------------------- Preview card --------------------------- */

export const PreviewCard = BasePreviewCard.Root;
export const PreviewCardTrigger = BasePreviewCard.Trigger;

export function PreviewCardContent({
  className,
  side,
  align,
  sideOffset = 8,
  ...props
}: UIProps<typeof BasePreviewCard.Popup> & PositionerProps) {
  return (
    <BasePreviewCard.Portal>
      <BasePreviewCard.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        className={positionerBase}
      >
        <BasePreviewCard.Popup
          className={cn(popupBase, "w-64 p-4 text-sm", className)}
          {...props}
        />
      </BasePreviewCard.Positioner>
    </BasePreviewCard.Portal>
  );
}
