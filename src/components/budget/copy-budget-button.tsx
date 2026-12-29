"use client";

import { Copy } from "lucide-react";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { copyBudget } from "@/server/actions";

/** Fills this month with last month's amounts, for categories without a budget yet. */
export function CopyBudgetButton({ month }: { month: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  if (!canEdit) return null;
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await copyBudget(month);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          toast.success(result.data ? `Copied ${result.data} amount${result.data === 1 ? "" : "s"} from last month` : "Every category already has a budget");
        })
      }
    >
      <Copy className="size-4" /> {pending ? "Copying…" : "Copy last month"}
    </Button>
  );
}
