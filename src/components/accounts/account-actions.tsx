"use client";

import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { EditAccountDialog, type EditableAccount } from "@/components/accounts/edit-account-dialog";
import { ColorPicker, IconPicker } from "@/components/accounts/icon-picker";
import { HistoryMenuItem } from "@/components/audit/history-link";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { deleteAccount, renameAccount, setAccountArchived } from "@/server/actions";

/** Rename / archive / delete menu for one account. */
export function AccountActions({
  account,
  money,
  banks = [],
  redirectTo,
}: {
  banks?: string[];
  /** Set on the account's own page: where to go once it is deleted. */
  redirectTo?: string;
  /** Set for a money account: its dialog edits the details, not just the name. */
  money?: EditableAccount;
  /** `icon` is passed for categories: their dialog then offers the icons too. */
  account: { id: string; name: string; system: boolean; used: boolean; archived: boolean; icon?: string; type?: "expense" | "income"; color?: number };
}) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState(account.name);
  const [icon, setIcon] = useState(account.icon);
  const [color, setColor] = useState(account.color);
  const [pending, setPending] = useState(false);

  async function rename(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await renameAccount(account.id, name, icon, color).finally(() => setPending(false));
    if (!result.ok) return toast.error(result.error);
    toast.success(account.icon ? "Category saved" : "Account renamed");
    setRenaming(false);
  }

  async function archive(archived: boolean) {
    const result = await setAccountArchived(account.id, archived);
    if (!result.ok) return toast.error(result.error);
    toast.success(archived ? `${account.name} archived` : `${account.name} restored`);
  }

  return (
    <>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${account.name}`} />}>
          <MoreHorizontal className="size-4" />
        </MenuTrigger>
        <MenuContent align="end">
          {canEdit && (
            <MenuItem onClick={() => setRenaming(true)}>
              <Pencil className="size-4" /> {account.icon || money ? "Edit" : "Rename"}
            </MenuItem>
          )}
          {canEdit && !account.system && (
            <MenuItem onClick={() => archive(!account.archived)}>
              {account.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              {account.archived ? "Restore" : "Archive"}
            </MenuItem>
          )}
          <HistoryMenuItem filters={{ item: account.id }} />
          {/* With history it can only be archived, so Delete isn't offered. */}
          {canEdit && !account.system && !account.used && (
            <>
              <MenuSeparator />
              <MenuItem onClick={() => setConfirmDelete(true)} className="text-destructive">
                <Trash2 className="size-4" /> Delete
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>

      {money && <EditAccountDialog account={money} banks={banks} open={renaming} onOpenChange={setRenaming} />}
      <Dialog open={renaming && !money} onOpenChange={setRenaming}>
        <DialogContent className={account.icon ? "max-w-md" : "max-w-sm"}>
          <DialogTitle>{account.icon ? "Edit category" : "Rename account"}</DialogTitle>
          <form onSubmit={rename} className="mt-4 flex flex-col gap-4">
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" autoFocus autoComplete="off" data-1p-ignore data-lpignore="true" data-bwignore />
            {account.icon && <IconPicker value={icon} onChange={setIcon} />}
            {account.type && <ColorPicker type={account.type} value={color} onChange={setColor} />}
            <DialogFooter className="mt-0">
              <Button type="button" variant="outline" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !name.trim()}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${account.name}?`}
        description="Nothing is recorded on it. You can restore it from the audit log."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deleteAccount(account.id);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success(`${account.name} deleted`);
          if (redirectTo) router.replace(redirectTo);
        }}
      />
    </>
  );
}
