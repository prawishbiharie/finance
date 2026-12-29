"use client";

import { MoreHorizontal, Pencil, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { deleteDocument, deleteEntry } from "@/server/actions";

/** Edit and delete buttons on a transaction page. */
export function EntryActions({
  entryId,
  editable,
  deleteWarning,
}: {
  entryId: string;
  editable: boolean;
  /** Extra consequence to mention, e.g. that payments are deleted too. */
  deleteWarning?: string;
}) {
  const canEdit = useCanEdit();
  const router = useRouter();
  const toast = useToast();
  if (!canEdit) return null;
  return (
    <>
      {editable && (
        <Button variant="outline" render={<Link href={`/transactions/${entryId}/edit`} />}>
          <Pencil className="size-4" /> Edit
        </Button>
      )}
      <ConfirmDialog
        trigger={
          <Button variant="outline" className="text-destructive">
            <Trash2 className="size-4" /> Delete
          </Button>
        }
        title="Delete this transaction?"
        description={["It is removed from every balance.", deleteWarning, "You can restore it from the audit log, its files for up to 30 days."].filter(Boolean).join(" ")}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deleteEntry(entryId);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success("Transaction deleted");
          router.push("/transactions");
        }}
      />
    </>
  );
}

/**
 * Undo one payment of a bill (or receipt of an invoice): deletes the payment, so the money is
 * back on its account and the bill is open again. Its files sit on the bill and stay.
 */
export function UndoPaymentButton({
  entryId,
  label,
  title,
  description,
  done,
}: {
  entryId: string;
  /** Names the button for screen readers ("Undo the payment of €22.00 on Dec 23"). */
  label: string;
  title: string;
  description: string;
  /** Toast after undoing. */
  done: string;
}) {
  const canEdit = useCanEdit();
  const toast = useToast();
  if (!canEdit) return null;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm" aria-label={label} className="text-muted-foreground">
          <Undo2 className="size-4" /> Undo
        </Button>
      }
      title={title}
      description={description}
      confirmLabel="Undo"
      onConfirm={async () => {
        const result = await deleteEntry(entryId);
        if (!result.ok) {
          toast.error(result.error);
          return false;
        }
        toast.success(done);
      }}
    />
  );
}

/** Delete a payable/receivable with everything booked on it. */
export function DocumentActions({ documentId, name, label }: { documentId: string; name: string; label: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" className="size-8" aria-label={`More for ${name}`} />}>
          <MoreHorizontal className="size-4" />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem onClick={() => setConfirm(true)} className="text-destructive">
            <Trash2 className="size-4" /> Delete
          </MenuItem>
        </MenuContent>
      </Menu>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete ${label}?`}
        description="Its payments go too, with any card fees. You can restore it from the audit log, its files for up to 30 days."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deleteDocument(documentId);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success("Deleted");
        }}
      />
    </>
  );
}
