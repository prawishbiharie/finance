"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";

import { cn, type UIProps } from "@/lib/utils";
import { XIcon } from "./icons";
import { backdropBase, closeButton } from "./styles";

/** A panel that slides in from an edge of the screen (mobile menus, filters, details). */
export const Sheet = BaseDialog.Root;
export const SheetTrigger = BaseDialog.Trigger;
export const SheetClose = BaseDialog.Close;

const sheetVariants = cva(
  "fixed z-50 flex flex-col gap-4 bg-popover p-6 text-popover-foreground shadow-xl outline-none transition-transform duration-300 ease-out",
  {
    variants: {
      side: {
        right:
          "inset-y-0 right-0 h-full w-3/4 max-w-sm border-l border-border data-starting-style:translate-x-full data-ending-style:translate-x-full",
        left: "inset-y-0 left-0 h-full w-3/4 max-w-sm border-r border-border data-starting-style:-translate-x-full data-ending-style:-translate-x-full",
        top: "inset-x-0 top-0 max-h-[85vh] border-b border-border data-starting-style:-translate-y-full data-ending-style:-translate-y-full",
        bottom:
          "inset-x-0 bottom-0 max-h-[85vh] border-t border-border data-starting-style:translate-y-full data-ending-style:translate-y-full",
      },
    },
    defaultVariants: { side: "right" },
  },
);

export function SheetContent({
  className,
  children,
  side,
  ...props
}: UIProps<typeof BaseDialog.Popup> & VariantProps<typeof sheetVariants>) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className={backdropBase} />
      <BaseDialog.Popup className={cn(sheetVariants({ side }), className)} {...props}>
        {children}
        <BaseDialog.Close
          aria-label="Close"
          className={closeButton}
        >
          <XIcon />
        </BaseDialog.Close>
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}

export function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mt-auto flex flex-col gap-2", className)} {...props} />;
}

export function SheetTitle({ className, ...props }: UIProps<typeof BaseDialog.Title>) {
  return <BaseDialog.Title className={cn("text-lg font-semibold", className)} {...props} />;
}

export function SheetDescription({ className, ...props }: UIProps<typeof BaseDialog.Description>) {
  return (
    <BaseDialog.Description className={cn("text-sm text-muted-foreground", className)} {...props} />
  );
}
