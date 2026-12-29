"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { HistoryMenuItem } from "@/components/audit/history-link";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuItem, MenuLinkItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { EditOnly, useCanEdit } from "@/components/workspace";
import { deleteGoal } from "@/server/actions";

export function GoalActions({ goalId, name }: { goalId: string; name: string }) {
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${name}`} className="text-muted-foreground" />}>
          <MoreHorizontal className="size-4" />
        </MenuTrigger>
        <MenuContent align="end">
          <EditOnly>
            <MenuLinkItem render={<Link href={`/goals/${goalId}/edit`} />}>
              <Pencil className="size-4" /> Edit
            </MenuLinkItem>
          </EditOnly>
          <HistoryMenuItem filters={{ item: goalId }} />
          <EditOnly>
            <MenuSeparator />
            <MenuItem onClick={() => setConfirmDelete(true)} className="text-destructive">
              <Trash2 className="size-4" /> Delete
            </MenuItem>
          </EditOnly>
        </MenuContent>
      </Menu>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${name}?`}
        description="Only the goal is deleted. Your accounts and transactions stay as they are."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deleteGoal(goalId);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success(`${name} deleted`);
        }}
      />
    </>
  );
}

/** Delete button on a goal's page. */
export function DeleteGoalButton({ goalId, name }: { goalId: string; name: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const router = useRouter();
  if (!canEdit) return null;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="text-destructive">
          <Trash2 className="size-4" /> Delete
        </Button>
      }
      title={`Delete ${name}?`}
      description="Only the goal is deleted. Your accounts and transactions stay as they are."
      confirmLabel="Delete"
      destructive
      onConfirm={async () => {
        const result = await deleteGoal(goalId);
        if (!result.ok) {
          toast.error(result.error);
          return false;
        }
        toast.success(`${name} deleted`);
        router.push("/goals");
      }}
    />
  );
}
