"use client";

import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { setRecurringAmount } from "@/server/actions";

/** Makes the amount last paid the one to expect from now on. */
export function NewPriceButton({ recurringId, amount }: { recurringId: string; amount: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [saving, startSaving] = useTransition();
  if (!canEdit) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={saving}
      onClick={() =>
        startSaving(async () => {
          const result = await setRecurringAmount(recurringId, amount);
          if (result.ok) toast.success("The new price is expected from now on");
          else toast.error(result.error);
        })
      }
    >
      Use the new price
    </Button>
  );
}
