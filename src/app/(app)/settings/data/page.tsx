import { Download, Upload } from "lucide-react";
import Link from "next/link";

import { DateInput } from "@/components/form/date-input";
import { SelectInput } from "@/components/form/select-input";
import { RestoreBackup } from "@/components/settings/restore-backup";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EditOnly } from "@/components/workspace";
import { RECEIPTS_MAX_BYTES } from "@/lib/backup";
import { formatBytes } from "@/lib/files";
import { receiptsSize } from "@/server/backup";
import { getFormat } from "@/server/format";
import { accountOptions, requireFinance } from "@/server/queries";

export const metadata = { title: "Data" };

const formats = [
  { value: "csv", label: "CSV (any spreadsheet)" },
  { value: "xlsx", label: "Excel (.xlsx)" },
  { value: "json", label: "JSON (for programs)" },
];
const qif = { value: "qif", label: "QIF (accounting apps; dates and account only)" };

const options = (list: { id: string; name: string }[]) => list.map(({ id, name }) => ({ value: id, label: name }));

const sheets = [
  ["transactions", "Transactions"],
  ["balances", "Balances"],
  ["categories", "Categories"],
  ["budgets", "Budgets"],
  ["recurring", "Recurring"],
  ["goals", "Goals"],
];

/** Backup, restore, downloads and bank files. Downloads are plain GET forms: the page stays. */
export default async function DataPage() {
  const { workspaceId, role, today, settings } = await requireFinance();
  const format = await getFormat();
  const [accounts, receipts] = await Promise.all([accountOptions(workspaceId), receiptsSize(workspaceId)]);
  const tooLarge = receipts.bytes > RECEIPTS_MAX_BYTES;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Full backup</CardTitle>
          <CardDescription>
            All your data in one zip file, ready to restore, plus transactions and balances as spreadsheets. Keep it
            somewhere private.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form method="get" action="/api/export/backup" className="flex flex-col gap-4">
            {receipts.files > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox name="receipts" value="1" defaultChecked={!tooLarge} disabled={tooLarge} className="mt-0.5" />
                <span>
                  Include {receipts.files} receipt{receipts.files === 1 ? "" : "s"} ({formatBytes(receipts.bytes, format)})
                  {tooLarge && (
                    <span className="block text-muted-foreground">
                      That is more than the {formatBytes(RECEIPTS_MAX_BYTES, format)} a backup can hold. Keep a copy of the file storage as well.
                    </span>
                  )}
                </span>
              </label>
            )}
            <Button type="submit" className="w-full">
              <Download className="size-4" /> Download backup
            </Button>
          </form>
        </CardContent>
      </Card>

      <EditOnly>
        <Card>
          <CardHeader>
            <CardTitle>Restore or copy from a backup</CardTitle>
            <CardDescription>You see what is in the file before anything changes.</CardDescription>
          </CardHeader>
          <CardContent>
            <RestoreBackup owner={role === "owner"} baseCurrency={settings.baseCurrency} timeZone={settings.timeZone} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Import from your bank</CardTitle>
            <CardDescription>CSV, OFX, QFX or QIF. You choose which rows come in and where they go.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full" render={<Link href="/transactions/import" />}>
              <Upload className="size-4" /> Import a bank file
            </Button>
          </CardContent>
        </Card>
      </EditOnly>

      <Card>
        <CardHeader>
          <CardTitle>Export transactions</CardTitle>
          <CardDescription>
            Leave a field empty for everything. For other filters, such as a tag or payee, filter the Transactions page
            and download from its ⋯ menu.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form method="get" action="/api/export/transactions" className="flex flex-col gap-4">
            <DateInput name="from" label="From" placeholder="The beginning" />
            <DateInput name="to" label="To" placeholder="The latest" />
            <SelectInput
              name="account"
              label="Account or category"
              items={[{ value: "", label: "All" }]}
              groups={[
                { label: "Accounts", items: options(accounts.money) },
                { label: "Expense categories", items: options(accounts.expense) },
                { label: "Income categories", items: options(accounts.income) },
              ]}
            />
            <SelectInput name="format" label="Format" items={[...formats, qif]} />
            <Button type="submit" className="w-full">
              <Download className="size-4" /> Download
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account balances</CardTitle>
          <CardDescription>The balance of every account at the end of a day, one row per account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="get" action="/api/export/balances" className="flex flex-col gap-4">
            <DateInput name="date" label="On" placeholder="Today" defaultValue={today} />
            <SelectInput name="format" label="Format" items={formats} />
            <Button type="submit" className="w-full">
              <Download className="size-4" /> Download
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Excel workbook</CardTitle>
          <CardDescription>The lists you tick, each on its own sheet.</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="get" action="/api/export/workbook" className="flex flex-col gap-4">
            <fieldset className="grid grid-cols-2 gap-2 text-sm">
              <legend className="sr-only">Sheets</legend>
              {sheets.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <Checkbox name="sheet" value={value} defaultChecked />
                  {label}
                </label>
              ))}
            </fieldset>
            <Button type="submit" className="w-full">
              <Download className="size-4" /> Download workbook
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
