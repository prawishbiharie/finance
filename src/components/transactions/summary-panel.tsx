"use client";

import { PanelRight } from "lucide-react";
import { useSyncExternalStore } from "react";

import { AsideLayout } from "@/components/layout/aside-layout";
import { Button } from "@/components/ui/button";

const key = "transactions-summary";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read() {
  try {
    return localStorage.getItem(key) === "open";
  } catch {
    return false;
  }
}

function useSummaryOpen() {
  return useSyncExternalStore(subscribe, read, () => false);
}

/** The header button that opens and closes the summary beside the list. */
export function SummaryToggle() {
  const open = useSummaryOpen();
  return (
    <Button
      variant="outline"
      size="icon"
      className="aria-pressed:bg-accent"
      aria-label="Summary panel"
      aria-pressed={open}
      title={open ? "Hide the summary" : "Show the summary"}
      onClick={() => {
        try {
          localStorage.setItem(key, open ? "closed" : "open");
        } catch {
          // Storage blocked: the panel stays as it is.
        }
        for (const listener of listeners) listener();
      }}
    >
      <PanelRight className="size-4" />
    </Button>
  );
}

/** The list at full width, with the summary beside it when asked for. */
export function SummaryLayout({ summary, children }: { summary: React.ReactNode; children: React.ReactNode }) {
  const open = useSummaryOpen();
  if (!open) return <div className="flex min-w-0 flex-col gap-6">{children}</div>;
  return (
    <AsideLayout label="Summary" aside={summary}>
      {children}
    </AsideLayout>
  );
}
