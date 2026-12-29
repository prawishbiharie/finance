"use client";

import { Toast as BaseToast } from "@base-ui/react/toast";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { useMemo } from "react";

import { cn } from "@/lib/utils";
import { XIcon } from "./icons";

/** Base UI's toast manager, for custom toasts beyond `useToast()`. */
export const useToastManager = BaseToast.useToastManager;

type ToastKind = "success" | "error" | "warning" | "info";

const kinds: Record<ToastKind, { icon: typeof Info; className: string }> = {
  success: { icon: CheckCircle2, className: "text-success" },
  error: { icon: XCircle, className: "text-destructive" },
  warning: { icon: AlertTriangle, className: "text-warning" },
  info: { icon: Info, className: "text-muted-foreground" },
};

/**
 * Toast helpers: `const toast = useToast(); toast.success("Saved", "Your changes are live.")`.
 * The raw manager (`add`, `close`, `update`, `promise`) is still available on the same object.
 */
export function useToast() {
  const manager = BaseToast.useToastManager();
  return useMemo(() => {
    const show = (type: ToastKind) => (title: string, description?: string) =>
      manager.add({ title, description, type });
    return {
      ...manager,
      success: show("success"),
      error: show("error"),
      warning: show("warning"),
      info: show("info"),
    };
  }, [manager]);
}

function ToastList() {
  const { toasts } = BaseToast.useToastManager();

  return toasts.map((toast) => {
    const kind = toast.type && toast.type in kinds ? kinds[toast.type as ToastKind] : undefined;
    return (
      <BaseToast.Root
        key={toast.id}
        toast={toast}
        className={cn(
          "absolute right-0 bottom-0 left-auto z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-lg border border-border bg-popover p-4 pr-9 text-popover-foreground shadow-lg select-none",
          "transition-[transform,opacity] duration-300 [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+(var(--toast-index)*-0.75rem)))_scale(calc(1-(var(--toast-index)*0.05)))]",
          "data-starting-style:translate-y-full data-starting-style:opacity-0 data-ending-style:opacity-0",
        )}
      >
        <BaseToast.Content className="flex gap-3">
          {kind && <kind.icon className={cn("mt-0.5 size-4 shrink-0", kind.className)} aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <BaseToast.Title className="text-sm font-medium" />
            <BaseToast.Description className="mt-1 text-sm text-muted-foreground" />
            <BaseToast.Action className="mt-3 inline-flex h-7 items-center rounded-md border border-input px-2 text-xs font-medium hover:bg-accent" />
          </div>
          <BaseToast.Close
            aria-label="Close"
            className="absolute top-2 right-2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <XIcon />
          </BaseToast.Close>
        </BaseToast.Content>
      </BaseToast.Root>
    );
  });
}

/** Wrap your app once. Use `useToast()` to show toasts. */
export function ToastProvider({
  children,
  ...props
}: React.ComponentProps<typeof BaseToast.Provider>) {
  return (
    <BaseToast.Provider {...props}>
      {children}
      <BaseToast.Portal>
        <BaseToast.Viewport className="fixed right-4 bottom-4 z-[100] flex w-80 max-w-[calc(100vw-2rem)]">
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}
