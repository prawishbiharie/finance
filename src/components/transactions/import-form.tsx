"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormError } from "@/components/form/fields";
import { OpeningBalanceSwitch } from "@/components/form/opening-balance";
import { useFormat } from "@/components/format";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { guessColumns, guessDateOrder, IMPORT_LIMIT, toImportRows, type Columns, type DateOrder, type ImportedRow } from "@/lib/bank-import";
import { csvLines } from "@/lib/csv";
import { fromUnits, toUnits } from "@/lib/money";
import { coveredByBalance } from "@/lib/opening";
import type { ImportInput } from "@/lib/schemas";
import { parseOfx, parseQif, statementTable, type Statement } from "@/lib/statement";
import { importTransactions, previewImport } from "@/server/actions";

type Option = { id: string; name: string; currency: string | null; icon: string | null; balanceDate: string | null };
type Accounts = { money: Option[]; expense: Option[]; income: Option[] };
type Item = { value: string; label: string };
type Group = { label: string; items: Item[] };
type Row = ImportedRow & { include: boolean; duplicate: boolean; transferDate?: string; future: boolean; target: string; tagIds: string[] };

const NONE = "-1";

/** OFX and QIF say what each field is, so there are no columns to choose. */
const statementColumns: Columns = { date: 0, description: 1, payee: 2, amount: 3, direction: -1, moneyOut: -1, moneyIn: -1 };

/** A labelled select over plain groups of values. */
function Choice({
  label,
  value,
  onChange,
  groups,
  placeholder = "Choose…",
  hideLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  groups: Group[];
  placeholder?: string;
  hideLabel?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {!hideLabel && <span className="text-sm font-medium">{label}</span>}
      <Select items={groups.flatMap((group) => group.items)} value={value || null} onValueChange={(next) => onChange(next ?? "")}>
        <SelectTrigger className="w-full min-w-0" aria-label={label}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {groups.map((group) => (
            <SelectGroup key={group.label}>
              {group.label && <SelectGroupLabel>{group.label}</SelectGroupLabel>}
              {group.items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ImportForm({ accounts, today }: { accounts: Accounts; today: string }) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [accountId, setAccountId] = useState(accounts.money.length === 1 ? accounts.money[0].id : "");
  const [table, setTable] = useState<{ header: string[]; rows: string[][]; lines?: number[] }>();
  const [columns, setColumns] = useState<Columns>();
  // Set for an OFX or QIF file; more than one account when the file holds several.
  const [statements, setStatements] = useState<Statement[]>();
  const [statement, setStatement] = useState(0);
  const [order, setOrder] = useState<DateOrder>("dmy");
  const [flip, setFlip] = useState(false);
  const [preview, setPreview] = useState<{ rows: Row[]; skipped: { place: string; reason: string }[] }>();
  const [keepBalance, setKeepBalance] = useState(true);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const account = accounts.money.find((a) => a.id === accountId);
  const currency = account?.currency ?? "";

  // Any change to what is read makes the preview out of date.
  function reset() {
    setPreview(undefined);
    setError(undefined);
  }

  async function read(file: File | undefined) {
    reset();
    setTable(undefined);
    setStatements(undefined);
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setError("That file is larger than 2 MB. Export a shorter period.");
    const bytes = await file.arrayBuffer();
    let text = new TextDecoder("utf-8").decode(bytes);
    // Some banks still write Windows-1252: its accented letters are not valid UTF-8.
    if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(bytes);
    const ofx = /<OFX>/i.test(text);
    if (ofx || /^\uFEFF?\s*!(Type|Account|Option|Clear)/i.test(text)) {
      const found = ofx ? parseOfx(text) : parseQif(text);
      if (found.length === 0) return setError("That file has no transactions in it.");
      setStatements(found);
      return pick(found, 0);
    }
    const [top, ...body] = csvLines(text);
    const rows = body.map((row) => row.cells);
    if (!top || rows.length === 0) return setError("That file has no rows under its header line.");
    const guess = guessColumns(top.cells);
    setTable({ header: top.cells, rows, lines: body.map((row) => row.line) });
    setColumns(guess);
    setOrder(guessDateOrder(rows.map((row) => row[guess.date] ?? "")));
  }

  function pick(list: Statement[], index: number) {
    const next = statementTable(list[index]);
    reset();
    setStatement(index);
    setTable(next);
    setColumns(statementColumns);
    setOrder(guessDateOrder(next.rows.map((row) => row[0])));
  }

  async function check() {
    if (!table || !columns || !account) return;
    setError(undefined);
    const result = toImportRows(table.rows, columns, order, currency);
    // OFX and QIF files have no line a transaction is on, so it goes by its number.
    const skipped = result.skipped.map(({ index, reason }) => ({ place: table.lines ? `Line ${table.lines[index]}` : `Transaction ${index + 1}`, reason }));
    let rows = flip ? result.rows.map((row) => ({ ...row, amount: fromUnits(-toUnits(row.amount)) })) : result.rows;
    if (rows.length === 0) {
      return setError(`No row could be read. ${skipped[0] ? `${skipped[0].place}: ${skipped[0].reason}.` : ""}`);
    }
    if (rows.length > IMPORT_LIMIT) return setError(`Import at most ${IMPORT_LIMIT} rows at a time; this file has ${rows.length}.`);
    rows = [...rows].sort((a, b) => b.date.localeCompare(a.date));
    setPending(true);
    const checked = await previewImport({ accountId, rows }).finally(() => setPending(false));
    if (!checked.ok) return setError(checked.error);
    setKeepBalance(true);
    setPreview({
      skipped,
      rows: rows.map((row, index) => {
        const { duplicate, transferDate, categoryId, payee, tagIds } = checked.data![index];
        // Money that has moved can't be dated ahead, so these can't be ticked.
        const future = row.date > today;
        return { ...row, payee, tagIds, duplicate, transferDate, future, include: !duplicate && !future, target: categoryId ? `category:${categoryId}` : "" };
      }),
    });
  }

  function update(index: number, change: Partial<Row>) {
    setPreview((current) => current && { ...current, rows: current.rows.map((row, i) => (i === index ? { ...row, ...change } : row)) });
  }

  const categoryItems = (list: Option[], prefix: string) =>
    list.map((c) => ({ value: `${prefix}:${c.id}`, label: `${c.icon ?? ""} ${c.name}`.trim() }));
  const transfers = (label: string) => ({
    label,
    items: accounts.money.filter((a) => a.id !== accountId && a.currency === currency).map((a) => ({ value: `transfer:${a.id}`, label: a.name })),
  });
  const outGroups = [{ label: "Category", items: categoryItems(accounts.expense, "category") }, transfers("Transfer to")];
  const inGroups = [
    { label: "Income", items: categoryItems(accounts.income, "category") },
    transfers("Transfer from"),
    { label: "Refund of spending on", items: categoryItems(accounts.expense, "refund") },
  ];

  // Fills every row of one direction that has no choice yet.
  function fill(out: boolean, target: string) {
    setPreview(
      (current) =>
        current && {
          ...current,
          rows: current.rows.map((row) => (!row.target && row.amount.startsWith("-") === out ? { ...row, target } : row)),
        },
    );
  }

  const chosen = preview?.rows.filter((row) => row.include) ?? [];
  const unfinished = chosen.filter((row) => !row.target).length;
  const future = preview?.rows.filter((row) => row.future).length ?? 0;
  // How many of the chosen rows each account's stated balance covers, on either side of a transfer.
  const inOpening = accounts.money
    .map((a) => ({
      ...a,
      count: chosen.filter(
        (row) => (a.id === accountId || row.target === `transfer:${a.id}`) && coveredByBalance([a], row.date).length > 0,
      ).length,
    }))
    .filter((a) => a.count > 0);

  async function save() {
    setPending(true);
    setError(undefined);
    const rows: ImportInput["rows"] = chosen.map(({ date, description, payee, amount, target, tagIds }) => {
      const [kind, id] = target.split(":");
      return { date, description, payee, amount, tagIds, target: { kind: kind as "category" | "refund" | "transfer", id } };
    });
    const result = await importTransactions({ accountId, rows, keepBalance }).finally(() => setPending(false));
    if (!result.ok) return setError(result.error);
    toast.success(`${rows.length} transaction${rows.length === 1 ? "" : "s"} imported`);
    router.push("/transactions");
  }

  const header = table?.header ?? [];
  const columnGroups = [
    { label: "", items: [{ value: NONE, label: "Not in this file" }, ...header.map((name, i) => ({ value: String(i), label: name || `Column ${i + 1}` }))] },
  ];
  const column = (key: keyof Columns, label: string) => (
    <Choice
      label={label}
      value={String(columns![key])}
      onChange={(value) => {
        setColumns({ ...columns!, [key]: Number(value) });
        reset();
      }}
      groups={columnGroups}
    />
  );
  const ready = Boolean(account && columns && columns.date >= 0 && (columns.amount >= 0 || columns.moneyIn >= 0 || columns.moneyOut >= 0));

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>File</CardTitle>
          <CardDescription>Download a CSV, OFX, QFX or QIF file from your bank. Nothing is saved until you press Import.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Choice
              label="Account"
              value={accountId}
              onChange={(value) => {
                setAccountId(value);
                reset();
              }}
              groups={[{ label: "", items: accounts.money.map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` })) }]}
            />
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Bank file
              <Input type="file" accept=".csv,.ofx,.qfx,.qif,text/csv,text/plain" onChange={(event) => read(event.target.files?.[0])} className="py-1.5" />
            </label>
          </div>

          {table && columns && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {statements && statements.length > 1 && (
                  <Choice
                    label="Account in the file"
                    value={String(statement)}
                    onChange={(value) => pick(statements, Number(value))}
                    groups={[{ label: "", items: statements.map((s, i) => ({ value: String(i), label: `${s.name} (${s.rows.length})` })) }]}
                  />
                )}
                {!statements && (
                  <>
                    {column("date", "Date")}
                    {column("description", "Description")}
                    {column("payee", "Payee")}
                    {column("amount", "Amount (signed)")}
                    {column("direction", "In or out")}
                    {column("moneyOut", "Money out")}
                    {column("moneyIn", "Money in")}
                  </>
                )}
                <Choice
                  label="Dates are written"
                  value={order}
                  onChange={(value) => {
                    setOrder(value as DateOrder);
                    reset();
                  }}
                  groups={[{ label: "", items: [{ value: "dmy", label: "Day first" }, { value: "mdy", label: "Month first" }] }]}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={flip}
                  onCheckedChange={(next) => {
                    setFlip(next);
                    reset();
                  }}
                />
                Flip in and out (some card files list purchases as positive)
              </label>
              <Button onClick={check} disabled={!ready || pending} className="self-start">
                {pending && !preview ? "Reading…" : "Preview"}
              </Button>
            </>
          )}
          {/* Once there is a preview, errors show next to its Import button instead. */}
          {!preview && <FormError message={error} />}
        </CardContent>
      </Card>

      {preview && (
        <Card>
          <CardHeader>
            <CardTitle>Preview</CardTitle>
            <CardDescription>
              {chosen.length} of {preview.rows.length} will be imported.
              {preview.rows.some((row) => row.duplicate) && " Rows that look recorded already are unticked."}
              {future > 0 && ` ${future} dated in the future can’t be imported.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {preview.skipped.length > 0 && (
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">
                  {preview.skipped.length} {table?.lines ? "line" : "transaction"}{preview.skipped.length === 1 ? "" : "s"} of the file could not be read
                </p>
                <ul className="mt-1 max-h-32 overflow-y-auto text-muted-foreground">
                  {preview.skipped.map(({ place, reason }) => (
                    <li key={place}>
                      {place}: {reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {inOpening.length > 0 && (
              <OpeningBalanceSwitch
                many
                checked={keepBalance}
                onChange={setKeepBalance}
                title={inOpening.map((a) => (
                  <p key={a.id}>
                    {a.count} row{a.count === 1 ? " is" : "s are"} dated on or before the opening balance of {a.name} (
                    {format.date(a.balanceDate!)}).
                  </p>
                ))}
              />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Choice label="Money out without a category goes to" value="" onChange={(value) => fill(true, value)} groups={outGroups} />
              <Choice label="Money in without a category goes to" value="" onChange={(value) => fill(false, value)} groups={inGroups} />
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <span className="sr-only">Import</span>
                  </TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-56">Category or transfer</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((row, index) => (
                  <TableRow key={index} className={row.include ? undefined : "opacity-60"}>
                    <TableCell>
                      <Checkbox
                        checked={row.include}
                        disabled={row.future}
                        onCheckedChange={(include) => update(index, { include })}
                        aria-label={`Import ${row.description}`}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{format.date(row.date)}</TableCell>
                    <TableCell className="max-w-64">
                      <span className="block truncate" title={row.description}>
                        {row.description}
                      </span>
                      {row.payee && row.payee !== row.description && <span className="block truncate text-xs text-muted-foreground">{row.payee}</span>}
                      {row.duplicate && (
                        <Badge variant="secondary">{row.transferDate ? `Transfer on ${format.date(row.transferDate)}?` : "Already recorded?"}</Badge>
                      )}
                      {row.future && <Badge variant="destructive">In the future</Badge>}
                    </TableCell>
                    <TableCell>
                      <Choice
                        hideLabel
                        label={`Category for ${row.description}`}
                        value={row.target}
                        onChange={(target) => update(index, { target })}
                        groups={row.amount.startsWith("-") ? outGroups : inGroups}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={toUnits(row.amount)} currency={currency} tone="flow" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {unfinished > 0 && (
              <p className="text-sm text-muted-foreground">
                {unfinished} row{unfinished === 1 ? " still needs" : "s still need"} a category.
              </p>
            )}
            <FormError message={error} />
            <Button onClick={save} disabled={pending || chosen.length === 0 || unfinished > 0} className="self-start">
              <Upload className="size-4" />
              {pending ? "Importing…" : `Import ${chosen.length} transaction${chosen.length === 1 ? "" : "s"}`}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
