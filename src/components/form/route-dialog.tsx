"use client";

import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const subscribe = () => () => {};

/**
 * A form in a dialog that the URL opens (`?new=1`), so links from anywhere can lead to it and
 * Back closes it. Closing goes to `closeHref`; a click outside doesn't, to keep what was typed.
 */
export function RouteDialog({
  title,
  description,
  closeHref,
  children,
}: {
  title: string;
  description?: string;
  closeHref: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  // Opened after hydration: a dialog that is already open in the first render never shows up.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <Dialog open={ready} onOpenChange={(open) => !open && router.replace(closeHref, { scroll: false })} disablePointerDismissal>
      <DialogContent className="max-w-2xl">
        <DialogTitle className="pr-8">{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
        <div className="mt-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
