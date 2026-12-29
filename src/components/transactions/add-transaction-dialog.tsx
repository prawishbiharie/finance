"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogScroll, DialogTitle } from "@/components/ui/dialog";
import { useCanEdit } from "@/components/workspace";
import { today } from "@/lib/dates";
import type { FlowInput } from "@/lib/schemas";
import { RecordForm, type RecordFormProps, type RecordType } from "./record-form";

/** What the add dialog starts with. */
export type AddTransactionRequest = {
  /** Expense when left out. */
  type?: RecordType;
  /** A bill (expense) or invoice (income): recorded now, paid later. */
  unpaid?: boolean;
  /** Starting values, such as a refund of an earlier expense (`refundDefaults`). */
  flowDefaults?: Partial<FlowInput>;
  /** A line under the title, such as what a refund is for. */
  description?: string;
};

/** The user's form options, loaded once by the app layout (see add-transaction.tsx). */
export type AddTransactionData = Pick<
  RecordFormProps,
  "accounts" | "currencies" | "counterparties" | "tags" | "rules" | "rates" | "payeeDefaults" | "lastTimes" | "baseCurrency" | "storageEnabled"
> & { timeZone: string };

/* The dialog lives once in the app layout; buttons anywhere open it through this store. `key`
   changes on every open, so each one starts with a fresh form. */
type State = { open: boolean; request: AddTransactionRequest; key: number; returnFocus: HTMLElement | null };
const closed: State = { open: false, request: {}, key: 0, returnFocus: null };
let state = closed;
const listeners = new Set<() => void>();

function setState(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function useAddTransaction() {
  return useSyncExternalStore(subscribe, () => state, () => closed);
}

/**
 * Opens the add-transaction dialog from anywhere (buttons, the command palette, menus). Focus
 * goes back to `returnFocus` when it closes: by default whatever had focus when it opened.
 */
export function openAddTransaction(request: AddTransactionRequest = {}, returnFocus?: HTMLElement | null) {
  const active = document.activeElement;
  setState({
    open: true,
    request,
    key: state.key + 1,
    returnFocus: returnFocus !== undefined ? returnFocus : active instanceof HTMLElement && active !== document.body ? active : null,
  });
}

function closeAddTransaction() {
  if (state.open) setState({ ...state, open: false });
}

function titleOf({ type, unpaid, flowDefaults }: AddTransactionRequest) {
  if (unpaid) return type === "income" ? "Add invoice" : "Add bill";
  if (type === "refund" && flowDefaults) return "Record a refund";
  return "Add transaction";
}

/** A kit Button that opens the add dialog, set up by `request`. */
export function AddTransactionButton({
  request,
  ...props
}: Omit<ButtonProps, "onClick" | "render"> & { request?: AddTransactionRequest }) {
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  return <Button aria-haspopup="dialog" {...props} onClick={() => openAddTransaction(request)} />;
}

/** The same, for a trigger with a look of its own (a getting-started step, a card). */
export function AddTransactionTrigger({
  request,
  ...props
}: Omit<React.ComponentProps<"button">, "onClick" | "type"> & { request?: AddTransactionRequest }) {
  return <button type="button" aria-haspopup="dialog" {...props} onClick={() => openAddTransaction(request)} />;
}

/**
 * The dialog frame: title and a scrolling body. Its body (`children`) is the form, streamed in
 * by the layout behind a loading state, so a click before the data is there still opens it.
 * Clicks outside don't close it, so a stray click never throws away what was typed.
 */
export function AddTransactionDialog({ children }: { children: React.ReactNode }) {
  const { open, request, returnFocus } = useAddTransaction();

  // Leaving the page (a link in the form, Back) closes it, rather than carrying it along.
  const pathname = usePathname();
  const shownOn = useRef(pathname);
  useEffect(() => {
    if (shownOn.current === pathname) return;
    shownOn.current = pathname;
    closeAddTransaction();
  }, [pathname]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeAddTransaction()} disablePointerDismissal>
      <DialogContent
        className="max-w-lg"
        scroll={false}
        initialFocus={() => {
          // The amount comes first for everything but a transfer, which starts at "From".
          const amount = document.querySelector<HTMLElement>("[data-add-transaction] input[name='amount']");
          return request.type !== "transfer" && amount ? amount : true;
        }}
        finalFocus={() => (returnFocus?.isConnected && returnFocus.checkVisibility() ? returnFocus : true)}
      >
        <div className="shrink-0 border-b border-border px-6 py-4 pr-12">
          <DialogTitle>{titleOf(request)}</DialogTitle>
          {request.description && <DialogDescription>{request.description}</DialogDescription>}
        </div>
        {/* The kit's scroll bar lies over the padding, so both sides of the form keep the same space. */}
        {/* The bottom padding is on what scrolls, where the form's pinned buttons expect it. */}
        <DialogScroll data-add-transaction viewportClassName="pb-6">
          <div className="px-6 pt-4">{children}</div>
        </DialogScroll>
      </DialogContent>
    </Dialog>
  );
}

/** The dialog's form, set up by the open request. */
export function AddTransactionForm({ data }: { data: AddTransactionData | null }) {
  const { request, key } = useAddTransaction();
  // Read when the dialog opens, so a tab left open overnight still starts on today.
  const [day] = useState(() => (data ? today(data.timeZone) : ""));
  if (!data) return null;

  const flowDefaults = request.unpaid ? { ...request.flowDefaults, settled: false } : request.flowDefaults;
  return (
    <RecordForm
      key={key}
      accounts={data.accounts}
      currencies={data.currencies}
      counterparties={data.counterparties}
      tags={data.tags}
      rules={data.rules}
      rates={data.rates}
      payeeDefaults={data.payeeDefaults}
      lastTimes={data.lastTimes}
      baseCurrency={data.baseCurrency}
      storageEnabled={data.storageEnabled}
      type={request.type ?? "expense"}
      flowDefaults={flowDefaults}
      today={day}
      onDone={closeAddTransaction}
    />
  );
}
