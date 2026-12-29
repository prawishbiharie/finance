"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormError } from "@/components/form/fields";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { setupParts, type SetupPart } from "@/lib/backup";
import { today } from "@/lib/dates";

type Summary = {
  exportedAt: string;
  baseCurrency: string;
  accounts: number;
  categories: number;
  transactions: number;
  payees: number;
  tags: number;
  rules: number;
  budgets: number;
  recurring: number;
  goals: number;
  receipts: number;
  missingReceipts: number;
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Pick a backup, see what is in it, then add parts of it or put it in place of everything. */
export function RestoreBackup({ owner, baseCurrency, timeZone }: { owner: boolean; baseCurrency: string; timeZone: string }) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [file, setFile] = useState<File>();
  const [restores, setRestores] = useState(0);
  const [summary, setSummary] = useState<Summary>();
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [parts, setParts] = useState<SetupPart[]>(Object.keys(setupParts) as SetupPart[]);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  /** Budgets have no currency of their own, so those of books in another one can't be used here. */
  const usable = (part: SetupPart) => part !== "budgets" || summary?.baseCurrency === baseCurrency;
  const wanted = parts.filter(usable);

  async function send(chosen: File, fields: [string, string][]) {
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/import/backup?${new URLSearchParams(fields)}`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: chosen,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) return setError(result?.error ?? "The file could not be sent. Try again.");
      return result;
    } catch {
      setError("The file could not be sent. Check your connection.");
    } finally {
      setPending(false);
    }
  }

  async function read(chosen: File | undefined) {
    setFile(chosen);
    setSummary(undefined);
    setConfirm("");
    setError(undefined);
    if (!chosen) return;
    const result = await send(chosen, [["mode", "check"]]);
    if (result) setSummary(result.summary);
  }

  async function run() {
    if (!file) return;
    const fields: [string, string][] =
      mode === "merge" ? [["mode", "merge"], ...wanted.map((part): [string, string] => ["part", part])] : [["mode", "replace"], ["confirm", confirm]];
    const result = await send(file, fields);
    if (!result) return;
    if (mode === "replace") toast.success("Backup restored");
    else {
      const total = Object.values(result.added as Record<string, number>).reduce((sum, n) => sum + n, 0);
      toast.success(`${count(total, "item")} added, ${result.skipped} already there or not usable`);
    }
    setSummary(undefined);
    setFile(undefined);
    setRestores((n) => n + 1);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Backup file
        <Input
          // Emptied after a restore, so the same file can be picked again.
          key={restores}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          onChange={(event) => read(event.target.files?.[0])}
          className="py-1.5"
        />
      </label>

      {summary && (
        <>
          <p className="text-sm text-muted-foreground">
            Made on {format.date(today(timeZone, new Date(summary.exportedAt)))}: {count(summary.transactions, "transaction")},{" "}
            {count(summary.accounts, "account")}, {count(summary.categories, "category", "categories")}, {count(summary.receipts, "receipt")},
            in {summary.baseCurrency}.
            {summary.missingReceipts > 0 && ` ${count(summary.missingReceipts, "receipt is", "receipts are")} not in the file.`}
          </p>

          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-2 font-medium">What to do with it</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="mode" className="mt-1 accent-primary" checked={mode === "merge"} onChange={() => setMode("merge")} />
              <span>
                Add parts of it
                <span className="block text-muted-foreground">Keeps your data. Anything with the same name is left as it is.</span>
              </span>
            </label>
            {owner && (
              <label className="flex items-start gap-2">
                <input type="radio" name="mode" className="mt-1 accent-primary" checked={mode === "replace"} onChange={() => setMode("replace")} />
                <span>
                  Replace everything
                  <span className="block text-muted-foreground">Removes all your current data and puts the backup in its place.</span>
                </span>
              </label>
            )}
          </fieldset>

          {mode === "merge" ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.entries(setupParts) as [SetupPart, string][]).map(([part, label]) => (
                  <label key={part} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={wanted.includes(part)}
                      disabled={!usable(part)}
                      onCheckedChange={(on) => setParts(on ? [...parts, part] : parts.filter((other) => other !== part))}
                    />
                    {label} ({summary[part]})
                  </label>
                ))}
              </div>
              {summary.baseCurrency !== baseCurrency && (
                <p className="text-sm text-muted-foreground">
                  This backup is in {summary.baseCurrency} and your books are in {baseCurrency}, so budgets, and rules that look at an amount, are left out.
                </p>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-2 text-sm">
              <p className="text-destructive">
                This can’t be undone. Download a backup of what you have now first, using the button above.
              </p>
              <label className="flex flex-col gap-1.5 font-medium">
                Type REPLACE to confirm
                <Input value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="off" />
              </label>
            </div>
          )}
        </>
      )}

      <FormError message={error} />
      {summary && (
        <Button
          onClick={run}
          variant={mode === "replace" ? "destructive" : "default"}
          disabled={pending || (mode === "merge" ? wanted.length === 0 : confirm !== "REPLACE")}
          className="self-start"
        >
          <Upload className="size-4" />
          {pending ? "Working…" : mode === "merge" ? "Add to my data" : "Replace everything"}
        </Button>
      )}
      {pending && !summary && <p className="text-sm text-muted-foreground">Reading…</p>}
    </div>
  );
}
