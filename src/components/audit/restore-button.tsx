"use client";

import { MoreHorizontal, Undo2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { restoreDeleted } from "@/server/actions";

function RestoreDialog({ eventId, name, open, onOpenChange }: { eventId: number; name: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const toast = useToast();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Restore ${name}?`}
      description="Everything comes back as it was when it was deleted."
      confirmLabel="Restore"
      onConfirm={async () => {
        const result = await restoreDeleted(eventId);
        if (!result.ok) {
          toast.error("Could not restore it", result.error);
          return false;
        }
        const { left } = result.data;
        toast.success("Restored", left.length > 0 ? `Without ${left.join(", and ")}.` : undefined);
      }}
    />
  );
}

/** The ⋯ menu of a line of the log about something deleted. */
export function RestoreMenu({ eventId, name }: { eventId: number; name: string }) {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${name}`} className="text-muted-foreground" />}>
          <MoreHorizontal className="size-4" />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem onClick={() => setOpen(true)}>
            <Undo2 className="size-4" /> Restore
          </MenuItem>
        </MenuContent>
      </Menu>
      <RestoreDialog eventId={eventId} name={name} open={open} onOpenChange={setOpen} />
    </>
  );
}

export function RestoreButton({ eventId, name }: { eventId: number; name: string }) {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Undo2 className="size-4" /> Restore
      </Button>
      <RestoreDialog eventId={eventId} name={name} open={open} onOpenChange={setOpen} />
    </>
  );
}
