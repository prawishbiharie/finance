"use client";

import { ArrowRight } from "lucide-react";
import { useState, useTransition } from "react";

import { useFormat } from "@/components/format";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { applyRuleToPast } from "@/server/actions";

export type PreviewRow = {
  entryId: string;
  date: string;
  description: string;
  counterparty: string | null;
  total: bigint;
  currency: string;
  category?: { from: string; to: string };
  payee?: string;
  tag?: string;
};

/** The past transactions a rule would change, all ticked, to apply or leave out one by one. */
export function ApplyRule({ ruleId, rows }: { ruleId: string; rows: PreviewRow[] }) {
  const format = useFormat();
  const toast = useToast();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const chosen = rows.filter((row) => !skipped.has(row.entryId)).map((row) => row.entryId);
  const all = chosen.length === rows.length;

  function toggle(id: string, on: boolean) {
    setSkipped((current) => {
      const next = new Set(current);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function apply() {
    startTransition(async () => {
      const result = await applyRuleToPast({ ruleId, ids: chosen });
      if (!result.ok) return void toast.error(result.error);
      const { changed } = result.data!;
      toast.success(`Rule applied to ${changed} ${changed === 1 ? "transaction" : "transactions"}`);
      setSkipped(new Set());
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-3 text-sm font-medium">
          <Checkbox
            checked={all}
            indeterminate={!all && chosen.length > 0}
            onCheckedChange={(on) => setSkipped(new Set(on ? [] : rows.map((row) => row.entryId)))}
          />
          {chosen.length} of {rows.length} selected
        </label>
        <Button onClick={apply} disabled={chosen.length === 0 || pending}>
          {pending ? "Applying…" : `Apply to ${chosen.length}`}
        </Button>
      </div>
      <ul className="flex flex-col divide-y divide-border border-t border-border">
        {rows.map((row) => (
          <li key={row.entryId} className="flex items-start gap-3 py-2.5">
            <Checkbox
              className="mt-0.5"
              checked={!skipped.has(row.entryId)}
              onCheckedChange={(on) => toggle(row.entryId, on)}
              aria-label={`Apply to ${row.description}, ${format.date(row.date)}`}
            />
            <div className="min-w-0 flex-1 text-sm">
              <p className="break-words">{row.description}</p>
              <p className="text-xs text-muted-foreground">
                {format.date(row.date)}
                {row.counterparty && ` · ${row.counterparty}`}
              </p>
              <ul className="mt-1 flex flex-col gap-0.5 text-xs">
                {row.category && <Change label="Category" from={row.category.from} to={row.category.to} />}
                {row.payee && <Change label="Payee" from={row.counterparty || "none"} to={row.payee} />}
                {row.tag && <li>Add tag {row.tag}</li>}
              </ul>
            </div>
            <Money value={row.total} currency={row.currency} className="text-sm" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Change({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <li className="flex flex-wrap items-center gap-1">
      <span className="text-muted-foreground">{label}:</span> {from}
      <ArrowRight className="size-3 text-muted-foreground" aria-label="becomes" /> <span className="font-medium">{to}</span>
    </li>
  );
}
