"use client";

import { Check, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useFormat } from "@/components/format";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { toDate, toIso } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { deleteReconciliation, saveReconciliation } from "@/server/actions";

export type StatementRow = {
  entryId: string;
  date: string;
  /** Debit-positive: money in is positive, on a card too. */
  amount: bigint;
  description: string;
  counterparty: string | null;
  wasPending: boolean;
  addedLater: boolean;
};

type Props = {
  accountId: string;
  currency: string;
  /** Money owed (a card or a loan): balances are typed and shown as what you owe. */
  owed: boolean;
  date: string;
  today: string;
  /** What the app has on the account at the end of `date`, debit-positive. */
  balance: bigint;
  lines: StatementRow[];
  hidden: number;
  saved?: { balance: bigint; pendingEntryIds: string[] };
  previousDate?: string;
};

/** Type the statement's balance, then untick what the bank doesn't show until nothing is left over. */
export function ReconcileForm({ accountId, currency, owed, date, today, balance, lines, hidden, saved, previousDate }: Props) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const sign = owed ? -1n : 1n;
  const [typed, setTyped] = useState(saved ? format.input(saved.balance * sign) : "");
  const [pending, setPending] = useState(() => new Set(saved?.pendingEntryIds));
  const [saving, startSaving] = useTransition();

  const invalid = typed.trim() ? format.amountError(typed, currency) : undefined;
  const parsed = invalid ? null : parseAmount(typed, currency);
  const onStatement = lines.reduce((sum, line) => (pending.has(line.entryId) ? sum - line.amount : sum), balance);
  const difference = parsed === null ? null : parsed * sign - onStatement;
  // One transaction that would close the gap on its own: ticked but not at the bank, or the reverse.
  const explains = (line: StatementRow) =>
    difference !== null && difference !== 0n && line.amount === (pending.has(line.entryId) ? difference : -difference);

  function toggle(entryId: string, ticked: boolean) {
    setPending((current) => {
      const next = new Set(current);
      if (ticked) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  }

  function save() {
    startSaving(async () => {
      const result = await saveReconciliation({ accountId, date, balance: typed, pendingEntryIds: [...pending] });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Reconciled to ${format.date(date)}`);
      router.push(`/accounts/${accountId}`);
    });
  }

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-4 pt-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-sm leading-none font-medium">Statement date</span>
              <DatePicker
                label="Statement date"
                value={toDate(date)}
                max={toDate(today)}
                onChange={(next) => next && router.replace(`/accounts/${accountId}/reconcile?date=${toIso(next)}`)}
                className="min-w-0"
              />
            </div>
            <label className="flex min-w-0 flex-col gap-1.5">
              <span className="text-sm leading-none font-medium">
                {owed ? "Amount owed on the statement" : "Balance on the statement"} ({currency})
              </span>
              <Input
                inputMode="decimal"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                aria-invalid={Boolean(invalid) || undefined}
                placeholder={format.decimal("0.00")}
              />
              {invalid && <span className="text-sm text-destructive">{invalid}</span>}
            </label>
          </div>

          <dl className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">In the app, counting ticked transactions</dt>
              <dd>
                <Money value={onStatement * sign} currency={currency} />
              </dd>
            </div>
            <div className="flex justify-between gap-4" role="status">
              <dt className="text-muted-foreground">Difference</dt>
              <dd className="text-right font-medium">
                {difference === null ? (
                  <span className="text-muted-foreground">Enter the statement balance</span>
                ) : difference === 0n ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <Check className="size-4" aria-hidden="true" /> They match
                  </span>
                ) : (
                  <span className="text-destructive">
                    The statement has {format.money(difference * sign, currency, { sign: "never" })}{" "}
                    {difference * sign > 0n ? "more" : "less"}
                  </span>
                )}
              </dd>
            </div>
          </dl>

          <div className="flex justify-end">
            <Button onClick={save} disabled={difference !== 0n || saving}>
              {saving ? "Saving…" : "Save reconciliation"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{previousDate ? `Since ${format.date(previousDate)}` : "Transactions"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            Untick anything the statement doesn’t show. If something on the statement is missing here, add it first.
          </p>
        </CardHeader>
        <CardContent>
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transactions to check for this date.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {lines.map((line) => (
                <li key={line.entryId} className="flex items-center gap-3 py-2.5">
                  <Checkbox
                    checked={!pending.has(line.entryId)}
                    onCheckedChange={(ticked) => toggle(line.entryId, ticked)}
                    aria-label={`${line.description}, ${format.date(line.date)}: on the statement`}
                  />
                  <div className="min-w-0 flex-1">
                    <Link href={`/transactions/${line.entryId}`} className="text-sm hover:underline">
                      {line.description}
                    </Link>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {format.date(line.date)}
                      {line.counterparty && ` · ${line.counterparty}`}
                      {line.wasPending && <Badge variant="secondary">Pending last time</Badge>}
                      {line.addedLater && <Badge variant="secondary">Added later</Badge>}
                      {explains(line) && <Badge variant="outline">Equals the difference</Badge>}
                    </span>
                  </div>
                  <Money value={line.amount} currency={currency} sign="exceptZero" tone="flow" className="text-sm" />
                </li>
              ))}
            </ul>
          )}
          {hidden > 0 && (
            <p className="pt-3 text-sm text-muted-foreground">
              {hidden} older transactions are not listed. They count as on the statement.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** Removes a saved reconciliation; the transactions stay as they are. */
export function RemoveReconciliation({ id, date }: { id: string; date: string }) {
  const format = useFormat();
  const canEdit = useCanEdit();
  const toast = useToast();

  if (!canEdit) return null;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove the reconciliation of ${format.date(date)}`}>
          <Trash2 className="size-4" />
        </Button>
      }
      title="Remove this reconciliation?"
      description={`The check of ${format.date(date)} is forgotten. Your transactions don’t change.`}
      confirmLabel="Remove"
      destructive
      onConfirm={async () => {
        const result = await deleteReconciliation(id);
        if (!result.ok) {
          toast.error(result.error);
          return false;
        }
        toast.success("Reconciliation removed");
      }}
    />
  );
}
