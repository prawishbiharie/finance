"use client";

import { AlertDialog as BaseAlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Drawer as BaseDrawer } from "@base-ui/react/drawer";
import { ScrollArea as BaseScrollArea } from "@base-ui/react/scroll-area";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { cn, type UIProps } from "@/lib/utils";
import { Button } from "./button";
import { XIcon } from "./icons";
import { ScrollBar } from "./scroll-area";
import { backdropBase, closeButton } from "./styles";

const frame =
  "fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-popover text-popover-foreground shadow-xl outline-none transition-[opacity,scale] duration-150 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0";
const popup = `${frame} overflow-y-auto p-6`;
const title = "text-lg font-semibold leading-none";
const description = "mt-2 text-sm text-muted-foreground";

/* ----------------------------- Dialog ----------------------------- */

/** What a form inside a dialog says about itself: something was typed, or it is being saved. */
type DialogFormState = { dirty: boolean; busy?: boolean };
const untouched: DialogFormState = { dirty: false };

const DialogFormContext = createContext<{
  report: (state: DialogFormState) => void;
  /** Set while the dialog asks whether to throw away what was typed. */
  asking: boolean;
  keep: () => void;
  discard: () => void;
} | null>(null);

/**
 * Keeps a form's dialog from closing by accident: Escape, the X or a click outside then ask first,
 * and do nothing while it is being saved. The form's own Cancel button closes it straight away.
 */
export function useDialogForm({ dirty, busy = false }: DialogFormState) {
  const report = useContext(DialogFormContext)?.report;
  useEffect(() => {
    report?.({ dirty, busy });
    return () => report?.(untouched);
  }, [report, dirty, busy]);
}

export function Dialog({ onOpenChange, ...props }: BaseDialog.Root.Props) {
  const form = useRef(untouched);
  const [leave, setLeave] = useState<{ close: () => void } | null>(null);
  const report = useCallback((state: DialogFormState) => void (form.current = state), []);
  const context = useMemo(
    () => ({
      report,
      asking: leave !== null,
      keep: () => setLeave(null),
      discard: () => {
        setLeave(null);
        leave?.close();
      },
    }),
    [report, leave],
  );
  return (
    <DialogFormContext value={context}>
      <BaseDialog.Root
        {...props}
        onOpenChange={(open, details) => {
          const { dirty, busy } = form.current;
          if (!open && (busy || dirty)) {
            details.cancel();
            if (!busy) setLeave({ close: () => onOpenChange?.(false, details) });
            return;
          }
          onOpenChange?.(open, details);
        }}
      />
    </DialogFormContext>
  );
}

function DiscardPrompt() {
  const form = useContext(DialogFormContext);
  if (!form) return null;
  return (
    <AlertDialog open={form.asking} onOpenChange={(open) => !open && form.keep()}>
      <AlertDialogContent className="max-w-sm">
        <AlertDialogTitle>Discard what you filled in?</AlertDialogTitle>
        <AlertDialogDescription>It has not been saved yet.</AlertDialogDescription>
        <DialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>Keep editing</AlertDialogClose>
          <Button variant="destructive" onClick={form.discard}>
            Discard
          </Button>
        </DialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const DialogTrigger = BaseDialog.Trigger;
export const DialogPortal = BaseDialog.Portal;

/**
 * The part of a dialog that scrolls. Its scroll bar lies over the padding instead of taking
 * width, so both sides keep the same space. `viewportClassName` pads what scrolls, which is
 * where a pinned footer expects the padding.
 */
export function DialogScroll({
  viewportClassName,
  className,
  children,
  ...props
}: UIProps<typeof BaseScrollArea.Root> & { viewportClassName?: string }) {
  return (
    <BaseScrollArea.Root className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)} {...props}>
      {/* Not a tab stop: a dialog that opens focuses its first control, not the scrolling box. */}
      <BaseScrollArea.Viewport
        tabIndex={-1}
        className={cn("size-full overscroll-contain rounded-[inherit] outline-none", viewportClassName)}
      >
        {/* Never wider than the dialog, so long names are cut off instead of scrolling sideways. */}
        <BaseScrollArea.Content style={{ minWidth: 0 }}>{children}</BaseScrollArea.Content>
      </BaseScrollArea.Viewport>
      <ScrollBar />
    </BaseScrollArea.Root>
  );
}

export function DialogContent({
  className,
  children,
  scroll = true,
  ...props
}: UIProps<typeof BaseDialog.Popup> & {
  /** `false` when the dialog lays out its own header and `DialogScroll`. */
  scroll?: boolean;
}) {
  const close = (
    <BaseDialog.Close aria-label="Close" className={cn(closeButton, scroll && "-top-2 -right-2")}>
      <XIcon />
    </BaseDialog.Close>
  );
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className={backdropBase} />
      <BaseDialog.Viewport>
        <BaseDialog.Popup className={cn(frame, "flex flex-col overflow-hidden", className)} {...props}>
          {scroll ? (
            <DialogScroll viewportClassName="p-6">
              <div className="relative">
                {children}
                {close}
              </div>
            </DialogScroll>
          ) : (
            <>
              {children}
              {close}
            </>
          )}
          <DiscardPrompt />
        </BaseDialog.Popup>
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  );
}

export function DialogTitle({
  className,
  ...props
}: UIProps<typeof BaseDialog.Title>) {
  return <BaseDialog.Title className={cn(title, className)} {...props} />;
}

export function DialogDescription({
  className,
  ...props
}: UIProps<typeof BaseDialog.Description>) {
  return (
    <BaseDialog.Description className={cn(description, className)} {...props} />
  );
}

export const DialogClose = BaseDialog.Close;

export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("sticky -bottom-6 z-10 -mx-6 mt-6 -mb-6 flex justify-end gap-2 bg-popover px-6 pt-3 pb-6", className)} {...props} />
  );
}

/* --------------------------- Alert dialog --------------------------- */

export const AlertDialog = BaseAlertDialog.Root;
export const AlertDialogTrigger = BaseAlertDialog.Trigger;
export const AlertDialogClose = BaseAlertDialog.Close;

export function AlertDialogContent({
  className,
  ...props
}: UIProps<typeof BaseAlertDialog.Popup>) {
  return (
    <BaseAlertDialog.Portal>
      <BaseAlertDialog.Backdrop className={backdropBase} />
      <BaseAlertDialog.Viewport>
        <BaseAlertDialog.Popup className={cn(popup, className)} {...props} />
      </BaseAlertDialog.Viewport>
    </BaseAlertDialog.Portal>
  );
}

export function AlertDialogTitle({
  className,
  ...props
}: UIProps<typeof BaseAlertDialog.Title>) {
  return <BaseAlertDialog.Title className={cn(title, className)} {...props} />;
}

export function AlertDialogDescription({
  className,
  ...props
}: UIProps<typeof BaseAlertDialog.Description>) {
  return (
    <BaseAlertDialog.Description className={cn(description, className)} {...props} />
  );
}

/* ------------------------------ Drawer ------------------------------ */

export const DrawerProvider = BaseDrawer.Provider;
export const Drawer = BaseDrawer.Root;
export const DrawerTrigger = BaseDrawer.Trigger;
export const DrawerClose = BaseDrawer.Close;

export function DrawerContent({
  className,
  children,
  ...props
}: UIProps<typeof BaseDrawer.Popup>) {
  return (
    <BaseDrawer.Portal>
      <BaseDrawer.Backdrop className={backdropBase} />
      <BaseDrawer.Viewport>
        <BaseDrawer.Popup
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 max-h-[85vh] rounded-t-xl border border-border bg-popover p-6 text-popover-foreground shadow-xl outline-none transition-transform duration-300 data-starting-style:translate-y-full data-ending-style:translate-y-full",
            className,
          )}
          {...props}
        >
          <BaseDrawer.Content>{children}</BaseDrawer.Content>
        </BaseDrawer.Popup>
      </BaseDrawer.Viewport>
    </BaseDrawer.Portal>
  );
}

export function DrawerTitle({
  className,
  ...props
}: UIProps<typeof BaseDrawer.Title>) {
  return <BaseDrawer.Title className={cn(title, className)} {...props} />;
}

export function DrawerDescription({
  className,
  ...props
}: UIProps<typeof BaseDrawer.Description>) {
  return (
    <BaseDrawer.Description className={cn(description, className)} {...props} />
  );
}
