"use client";

import { MoreHorizontal, Pencil, Store, Trash2 } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";

import { HistoryMenuItem } from "@/components/audit/history-link";
import { Fit } from "@/components/fit";
import { useFormat } from "@/components/format";
import { useListControls } from "@/components/list-controls";
import { Money } from "@/components/money";
import { PayeeAvatar } from "@/components/payee-avatar";
import { RowLink } from "@/components/row-link";
import { AddPayeeButton } from "@/components/settings/payee-details-dialog";
import { NO_KIND } from "@/components/settings/payee-filters";
import { RenamePayeeDialog } from "@/components/settings/rename-payee";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { EditOnly, useCanEdit } from "@/components/workspace";
import { type IsoDate } from "@/lib/dates";
import { type PayeeKind, payeeHref, payeeKinds } from "@/lib/payees";
import { cn } from "@/lib/utils";
import { deletePayee } from "@/server/actions";

type Payee = {
  name: string;
  aliases: string[];
  entries: number;
  last: IsoDate | null;
  added: boolean;
  kind: PayeeKind | null;
  /** Left out for a payee with nothing under a category yet. */
  type?: "income" | "expense";
  /** This year, in the base currency. */
  year?: bigint;
};

/** Name, this year and last used; narrow lists leave the last one out. */
const columns = "grid min-w-0 flex-1 items-center grid-cols-[minmax(0,1fr)_5.5rem] gap-x-2 @xl:gap-x-3 @xl:grid-cols-[minmax(0,1fr)_8.5rem_6rem]";

/** Payees, searched and sorted from the header; each links to its page and can be renamed. */
export function PayeeList({ payees, currency, ...options }: { payees: Payee[]; currency: string } & React.ComponentProps<typeof AddPayeeButton>) {
  const format = useFormat();
  const canEdit = useCanEdit();
  const { query, sort, filter } = useListControls();
  const [renaming, setRenaming] = useState<Payee | null>(null);
  const [removing, setRemoving] = useState<Payee>();
  const deferredQuery = useDeferredValue(query);
  const toast = useToast();

  const shown = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = payees.filter((p) => [p.name, ...p.aliases].some((name) => name.toLowerCase().includes(q)) && (!filter || (p.kind ?? NO_KIND) === filter));
    const spent = (p: Payee) => p.year ?? 0n;
    if (sort === "total") list.sort((a, b) => (spent(b) > spent(a) ? 1 : spent(b) < spent(a) ? -1 : a.name.localeCompare(b.name)));
    if (sort === "entries") list.sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name));
    if (sort === "last") list.sort((a, b) => (b.last ?? "").localeCompare(a.last ?? "") || a.name.localeCompare(b.name));
    return list;
  }, [payees, deferredQuery, sort, filter]);

  if (payees.length === 0) {
    return (
      <EmptyState
        icon={<Store className="size-5" />}
        title="No payees yet"
        description={canEdit ? "Add one here, or import a bank file: the names in it are added for you." : undefined}
        action={<AddPayeeButton {...options} />}
        className="border-0 py-8"
      />
    );
  }

  return (
    <div className="@container flex flex-col gap-3">
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{query.trim() ? `No payee matches “${query.trim()}”.` : "No payee has that type."}</p>
      ) : (
        <div>
          {/* Headings for the eye; each cell says what it is to a screen reader. */}
          <div aria-hidden="true" className="hidden gap-2 border-b border-border pb-2 text-xs font-medium text-muted-foreground @xl:flex">
            <span className={columns}>
              <span>Name</span>
              <span className="text-right">This year</span>
              <span className="text-right">Last used</span>
            </span>
            <span className="w-9 shrink-0" />
          </div>
          <ul className="divide-y divide-border">
          {shown.map((payee) => (
            <li key={payee.name} className="flex items-center gap-2 py-1">
              <RowLink href={payeeHref(payee.name)} className={cn(columns, "-mx-2 px-2 py-2")}>
                <span className="flex min-w-0 items-center gap-3">
                  <PayeeAvatar name={payee.name} className="size-8 text-xs" />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium break-words @xl:truncate">{payee.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {payee.kind && `${payeeKinds[payee.kind]} · `}
                      {payee.entries} transaction{payee.entries === 1 ? "" : "s"}
                    </span>
                  </span>
                </span>
                <span className="min-w-0 text-right text-sm">
                  <span className="sr-only">This year: </span>
                  {!payee.year ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <Fit>
                      <Money value={payee.year} currency={currency} tone={payee.type === "income" ? "flow" : "none"} sign={payee.type === "income" ? "exceptZero" : "auto"} />
                    </Fit>
                  )}
                </span>
                <span className="hidden text-right text-sm text-muted-foreground @xl:block">
                  <span className="sr-only">Last used: </span>
                  {payee.last ? format.nearDate(payee.last) : "Never"}
                </span>
              </RowLink>
              <Menu>
                <MenuTrigger
                  render={<Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Actions for ${payee.name}`} />}
                >
                  <MoreHorizontal className="size-4" />
                </MenuTrigger>
                <MenuContent align="end">
                  <EditOnly>
                    <MenuItem onClick={() => setRenaming(payee)}>
                      <Pencil className="size-4" /> Rename
                    </MenuItem>
                  </EditOnly>
                  <HistoryMenuItem filters={{ type: "payee", q: payee.name }} />
                  {canEdit && payee.added && (
                    <MenuItem onClick={() => setRemoving(payee)} className="text-destructive">
                      <Trash2 className="size-4" /> Delete
                    </MenuItem>
                  )}
                </MenuContent>
              </Menu>
            </li>
          ))}
          </ul>
        </div>
      )}

      <RenamePayeeDialog payee={renaming} names={payees.map((p) => p.name)} onClose={() => setRenaming(null)} />

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title={`Delete “${removing?.name}”?`}
        description="No transactions use it. Any details you saved for it go too."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deletePayee({ name: removing!.name });
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success(`${removing!.name} deleted`);
        }}
      />
    </div>
  );
}
