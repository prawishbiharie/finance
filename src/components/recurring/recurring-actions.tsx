"use client";

import { Check, MoreHorizontal, Pencil, SkipForward, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { HistoryMenuItem } from "@/components/audit/history-link";
import { useFormat } from "@/components/format";
import { OccurrenceDialog, type OccurrenceAccounts, type OccurrenceTarget } from "@/components/recurring/occurrence-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuItem, MenuLinkItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { EditOnly, useCanEdit } from "@/components/workspace";
import { deleteRecurring, skipOccurrence, undoSkip } from "@/server/actions";

/** "Mark paid" for the next occurrence, plus skip, edit and delete. */
export function RecurringActions({
  target,
  accounts,
  today,
  compact = false,
}: {
  target: OccurrenceTarget;
  accounts: OccurrenceAccounts;
  today: string;
  /** Icon-only menu next to the button (lists) instead of separate buttons (detail page). */
  compact?: boolean;
}) {
  const format = useFormat();
  const canEdit = useCanEdit();
  const toast = useToast();
  const [recording, setRecording] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const expense = target.type === "expense";

  async function skip() {
    const result = await skipOccurrence(target.recurringId, target.occurrence);
    if (!result.ok) return toast.error(result.error);
    const id = toast.add({
      type: "success",
      title: `Skipped ${format.date(target.occurrence)}`,
      timeout: 10_000,
      actionProps: {
        children: "Undo",
        onClick: async () => {
          toast.close(id);
          const undone = await undoSkip(target.recurringId, target.occurrence);
          if (undone.ok) toast.success("Skip undone");
          else toast.error(undone.error);
        },
      },
    });
  }

  return (
    <>
      <span className="flex items-center gap-1">
        {canEdit && (
          <Button variant={compact ? "outline" : "default"} size="sm" onClick={() => setRecording(true)}>
            <Check className="size-4" /> {expense ? "Mark paid" : "Mark received"}
          </Button>
        )}
        {compact ? (
          <Menu>
            <MenuTrigger render={<Button variant="ghost" size="icon" className="size-8" aria-label={`More for ${target.name}`} />}>
              <MoreHorizontal className="size-4" />
            </MenuTrigger>
            <MenuContent align="end">
              <EditOnly>
                <MenuItem onClick={skip}>
                  <SkipForward className="size-4" /> Skip this one
                </MenuItem>
                <MenuLinkItem render={<Link href={`/recurring/${target.recurringId}/edit`} />}>
                  <Pencil className="size-4" /> Edit
                </MenuLinkItem>
              </EditOnly>
              <HistoryMenuItem filters={{ item: target.recurringId }} />
              <EditOnly>
                <MenuSeparator />
                <MenuItem onClick={() => setConfirmDelete(true)} className="text-destructive">
                  <Trash2 className="size-4" /> Delete
                </MenuItem>
              </EditOnly>
            </MenuContent>
          </Menu>
        ) : (
          canEdit && (
            <Button variant="ghost" size="sm" onClick={skip}>
              <SkipForward className="size-4" /> Skip
            </Button>
          )
        )}
      </span>

      {recording && (
        <OccurrenceDialog target={target} accounts={accounts} today={today} open={recording} onOpenChange={setRecording} />
      )}
      <DeleteRecurringDialog
        recurringId={target.recurringId}
        name={target.name}
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
      />
    </>
  );
}

function DeleteRecurringDialog({
  recurringId,
  name,
  open,
  onOpenChange,
  trigger,
  redirectTo,
}: {
  recurringId: string;
  name: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactElement;
  redirectTo?: string;
}) {
  const toast = useToast();
  const router = useRouter();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      title={`Delete ${name}?`}
      description="It stops showing up as upcoming. Transactions already recorded for it stay."
      confirmLabel="Delete"
      destructive
      onConfirm={async () => {
        const result = await deleteRecurring(recurringId);
        if (!result.ok) {
          toast.error(result.error);
          return false;
        }
        toast.success(`${name} deleted`);
        if (redirectTo) router.push(redirectTo);
      }}
    />
  );
}

/** Delete button on a recurring item's page. */
export function DeleteRecurringButton({ recurringId, name }: { recurringId: string; name: string }) {
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  return (
    <DeleteRecurringDialog
      recurringId={recurringId}
      name={name}
      redirectTo="/recurring"
      trigger={
        <Button variant="outline" className="text-destructive">
          <Trash2 className="size-4" /> Delete
        </Button>
      }
    />
  );
}
