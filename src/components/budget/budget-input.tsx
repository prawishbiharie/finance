"use client";

import { useRef, useState, useTransition } from "react";

import { useFormat } from "@/components/format";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { parseAmount, toUnits } from "@/lib/money";
import { cn } from "@/lib/utils";
import { setBudget } from "@/server/actions";

/** A category's budget for the month, saved when the field loses focus or on Enter; Escape puts it back. Empty removes it. */
export function BudgetInput({
  categoryId,
  categoryName,
  month,
  currency,
  value,
}: {
  categoryId: string;
  categoryName: string;
  month: string;
  currency: string;
  /** Decimal string, or "" when no budget is set. */
  value: string;
}) {
  const format = useFormat();
  const canEdit = useCanEdit();
  const toast = useToast();
  const [text, setText] = useState(value ? format.input(value) : "");
  const [saved, setSaved] = useState(text);
  const [pending, startTransition] = useTransition();
  // Leaving the field saves it, and Escape leaves it too: before `text` is back to what it was.
  const cancelled = useRef(false);

  function save() {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const next = text.trim();
    if (next === saved) return;
    if (next && parseAmount(next, currency) === null) {
      toast.error(format.amountError(next, currency)!);
      return;
    }
    startTransition(async () => {
      const result = await setBudget({ categoryId, month, amount: next });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      // Zero removes the budget, so the field shows there is none.
      const kept = parseAmount(next, currency) ? next : "";
      setText(kept);
      setSaved(kept);
    });
  }

  if (!canEdit) return <span className="text-sm text-muted-foreground tabular-nums">{value ? format.money(toUnits(value), currency) : "No budget"}</span>;

  return (
    <Input
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          cancelled.current = true;
          setText(saved);
          event.currentTarget.blur();
        }
      }}
      inputMode="decimal"
      autoComplete="off"
      placeholder={format.money(0n, currency)}
      aria-label={`Budget for ${categoryName}`}
      aria-busy={pending}
      className={cn("h-8 w-28 text-right tabular-nums", pending && "opacity-60")}
    />
  );
}
