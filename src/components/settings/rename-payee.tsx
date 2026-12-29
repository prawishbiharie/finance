"use client";

import { TextCursorInput } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { payeeHref } from "@/lib/payees";
import { renamePayee } from "@/server/actions";

type Payee = { name: string; entries: number };

/** "Rename" on a payee's own page, which moves along to the new name. */
export function RenamePayeeButton({ payee, names }: { payee: Payee; names: string[] }) {
  const canEdit = useCanEdit();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <TextCursorInput className="size-4" /> Rename
      </Button>
      <RenamePayeeDialog payee={open ? payee : null} names={names} onClose={() => setOpen(false)} onRenamed={(name) => router.replace(payeeHref(name))} />
    </>
  );
}

/** Gives a payee another name everywhere, or merges it with the one that has that name. */
export function RenamePayeeDialog({
  payee,
  names,
  onClose,
  onRenamed,
}: {
  payee: Payee | null;
  /** All payees, to say so when the two will be merged. */
  names: string[];
  onClose: () => void;
  onRenamed?: (name: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [shownFor, setShownFor] = useState<Payee | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  // Each time it opens, it starts from the current name.
  if ((payee !== null) !== wasOpen) {
    setWasOpen(payee !== null);
    if (payee) {
      setShownFor(payee);
      setName(payee.name);
      setError(undefined);
    }
  }
  // The last payee stays on screen while the dialog animates closed.
  const shown = payee ?? shownFor;
  const target = name.trim();
  const lower = target.toLowerCase();
  const merges = Boolean(payee && target && lower !== payee.name.toLowerCase() && names.some((other) => other.toLowerCase() === lower));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!payee) return;
    setPending(true);
    const result = await renamePayee({ from: payee.name, to: target }).finally(() => setPending(false));
    if (!result.ok) return setError(result.error);
    toast.success(merges ? `Merged into ${target}` : `Renamed to ${target}`);
    onClose();
    onRenamed?.(target);
  }

  return (
    <Dialog open={payee !== null} onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Rename payee</DialogTitle>
        <DialogDescription>
          Changes {shown?.entries} transaction{shown?.entries === 1 ? "" : "s"}, and any bills, invoices, recurring items and
          rules that use this name. Bank files and search still find it by the old name.
        </DialogDescription>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
          <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="New name" maxLength={120} autoFocus />
          {merges && <p className="text-sm text-muted-foreground">{target} already exists: the two will be merged.</p>}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="mt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !target || target === shown?.name}>
              {pending ? "Saving…" : merges ? "Merge" : "Rename"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
