import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { EntriesCard, MonthlyCard, TopCard } from "@/components/activity-cards";
import { Detail, DetailLayout, SummaryCard } from "@/components/detail-page";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { Money, MoneyList } from "@/components/money";
import { PayTo } from "@/components/pay-to";
import { PayeeDetailsDialog } from "@/components/settings/payee-details-dialog";
import { RenamePayeeButton } from "@/components/settings/rename-payee";
import { AddTransactionButton } from "@/components/transactions/add-transaction-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageNumber } from "@/lib/entry-filters";
import { toUnits } from "@/lib/money";
import { websiteOf } from "@/lib/payee-picture";
import { contactHref, payeeHref, payeeKinds } from "@/lib/payees";
import { activity, largest, mainType, total } from "@/server/activity";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import {
  accountOptions,
  bankChoices,
  getPayee,
  lastPaid,
  listDocuments,
  listEntries,
  listPayees,
  listRecurring,
  payeeAlsoCalled,
  requireFinance,
} from "@/server/queries";
import { listRules } from "@/server/rules";

export async function generateMetadata({ searchParams }: PageProps<"/payees/view">) {
  const { name } = await searchParams;
  return itemTitle("payee", typeof name === "string" ? name : "", "Payee");
}

export default async function PayeePage({ searchParams }: PageProps<"/payees/view">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const { name, page } = await searchParams;
  if (typeof name !== "string" || !name) notFound();
  const base = settings.baseCurrency;
  const record = await getPayee(workspaceId, name);
  const [payees, { lines, missing }, list, accounts, recurring, bills, invoices, rules, banks] = await Promise.all([
    listPayees(workspaceId),
    activity(workspaceId, { payee: name }, base),
    listEntries(workspaceId, { payee: name, page: pageNumber(page) }, { day: today }),
    accountOptions(workspaceId, { keep: [record?.categoryId, record?.accountId] }),
    listRecurring(workspaceId),
    listDocuments(workspaceId, "payable", today),
    listDocuments(workspaceId, "receivable", today),
    listRules(workspaceId),
    bankChoices(workspaceId),
  ]);
  // Names differing only in capitals are one payee.
  const same = (other: string | null) => other?.toLowerCase() === name.toLowerCase();
  const listed = payees.find((payee) => same(payee.name));
  if (!record && !listed) {
    // The name it had before, or the one its bank uses.
    const now = await payeeAlsoCalled(workspaceId, name);
    if (now) redirect(payeeHref(now));
    notFound();
  }

  const thisMonth = lines.filter((line) => line.date.slice(0, 7) === today.slice(0, 7));
  const thisYear = lines.filter((line) => line.date.slice(0, 4) === today.slice(0, 4));
  const type = mainType(lines);
  const last = await lastPaid(workspaceId, name, type, today);
  const of = (list: typeof lines) => list.filter((line) => line.type === type);
  // What one purchase comes to: money that came back is not a purchase of less than nothing.
  const amounts = [...Map.groupBy(of(lines), (line) => line.entryId).values()].map(total).filter((units) => units > 0n);
  const category = [...accounts.expense, ...accounts.income].find((a) => a.id === record?.categoryId);
  const account = accounts.money.find((a) => a.id === record?.accountId);

  const repeating = recurring.filter((item) => same(item.name));
  const open = [...bills, ...invoices].filter((document) => same(document.counterparty));
  const unpaid = (["payable", "receivable"] as const).map((kind) => {
    const amounts = new Map<string, bigint>();
    for (const document of open) if (document.kind === kind) amounts.set(document.currency, (amounts.get(document.currency) ?? 0n) + document.outstanding);
    return { label: kind === "payable" ? "Still to pay" : "Still to receive", amounts };
  });
  const matching = rules.filter((rule) => same(rule.payee) || [name, ...(record?.aliases ?? [])].some((called) => called.toLowerCase().includes(rule.match.toLowerCase())));

  return (
    <AppPage
      section={{ label: "Payees", href: "/payees" }}
      title={name}
      ownTitle
      actions={
        <>
          <RenamePayeeButton payee={{ name: listed?.name ?? name, entries: listed?.entries ?? 0 }} names={payees.map((payee) => payee.name)} />
          <PayeeDetailsDialog
            accounts={accounts}
            banks={banks}
            initial={{
              name,
              kind: record?.kind ?? "",
              categoryId: category?.id ?? "",
              accountId: account?.id ?? "",
              contact: record?.contact ?? "",
              website: record?.website ?? "",
              bank: record?.bank ?? "",
              accountNumber: record?.accountNumber ?? "",
              aliases: record?.aliases.join("\n") ?? "",
              notes: record?.notes ?? "",
              picture: record?.picture ?? "",
            }}
          />
          <AddTransactionButton request={{ type, flowDefaults: { counterparty: listed?.name ?? name } }}>
            <Plus className="size-4" /> Add transaction
          </AddTransactionButton>
        </>
      }
    >
      <DetailLayout
        side={
          <>
            <TopCard
              title="Categories"
              currency={base}
              rows={largest(of(lines), (line) => line.categoryId).map(({ line, units }) => ({
                key: line.categoryId,
                name: (
                  <Link href={`/categories/${line.categoryId}`} className="hover:underline">
                    {line.icon} {line.category}
                  </Link>
                ),
                units,
              }))}
            />
            {(repeating.length > 0 || open.length > 0) && (
              <Card>
                <CardHeader>
                  <CardTitle>Coming up</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-border text-sm">
                    {open.map((document) => (
                      <li key={document.id} className="flex items-center justify-between gap-3 py-2">
                        <Link href={document.entryId ? `/transactions/${document.entryId}` : "/upcoming?view=bills"} className="min-w-0 truncate hover:underline">
                          {document.description}
                          <span className="block text-xs text-muted-foreground">
                            {document.kind === "payable" ? "Bill" : "Invoice"}
                            {document.dueDate && `, due ${format.date(document.dueDate)}`}
                          </span>
                        </Link>
                        <Money value={document.outstanding} currency={document.currency} />
                      </li>
                    ))}
                    {repeating.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                        <Link href={`/recurring/${item.id}`} className="min-w-0 truncate hover:underline">
                          Repeats
                          <span className="block text-xs text-muted-foreground">Next {format.date(item.nextDate)}</span>
                        </Link>
                        <Money value={toUnits(item.amount)} currency={item.currency} />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            {matching.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Rules</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-1 text-sm">
                    {matching.map((rule) => (
                      <li key={rule.id}>
                        <Link href="/rules" className="hover:underline">
                          When it contains “{rule.match}”
                        </Link>
                        {!rule.enabled && <span className="text-muted-foreground"> (off)</span>}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </>
        }
      >
        <SummaryCard
          title={name}
          subtitle={record?.kind ? payeeKinds[record.kind] : undefined}
          figure={<Money value={total(of(thisYear))} currency={base} />}
          badge={<span className="text-xs text-muted-foreground">{type === "income" ? "Received" : "Spent"} this year</span>}
        >
          {last && (
            <Detail label={type === "income" ? "Last received" : "Last paid"}>
              <Link href={`/transactions/${last.entryId}`} className="underline-offset-4 hover:underline">
                {format.date(last.date)}
              </Link>{" "}
              · <Money value={last.amount} currency={last.currency} />
            </Detail>
          )}
          {unpaid.map(
            ({ label, amounts }) =>
              amounts.size > 0 && (
                <Detail key={label} label={label}>
                  <MoneyList amounts={amounts} className="items-start" />
                </Detail>
              ),
          )}
          <Detail label="This month">
            <Money value={total(of(thisMonth))} currency={base} />
          </Detail>
          <Detail label="Average amount">
            {amounts.length ? <Money value={amounts.reduce((sum, units) => sum + units, 0n) / BigInt(amounts.length)} currency={base} /> : "—"}
          </Detail>
          <Detail label="Default category">{category ? `${category.icon ?? ""} ${category.name}` : "None"}</Detail>
          <Detail label="Default account">{account?.name ?? "None"}</Detail>
          {record?.contact && (
            <Detail label="Phone or email">
              {contactHref(record.contact) ? (
                <a href={contactHref(record.contact)!} className="underline-offset-4 hover:underline">
                  {record.contact}
                </a>
              ) : (
                record.contact
              )}
            </Detail>
          )}
          {record?.website && (
            <Detail label="Website">
              {websiteOf(record.website) ? (
                <a href={websiteOf(record.website)!} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
                  {record.website.replace(/^https?:\/\//i, "")}
                </a>
              ) : (
                record.website
              )}
            </Detail>
          )}
          {record?.accountNumber ? (
            <Detail label="Pay to">
              <PayTo bank={record.bank} accountNumber={record.accountNumber} />
            </Detail>
          ) : (
            record?.bank && <Detail label="Bank">{record.bank}</Detail>
          )}
          {record && record.aliases.length > 0 && <Detail label="Other names">{record.aliases.join(", ")}</Detail>}
          {record?.notes && (
            <Detail label="Notes">
              <span className="whitespace-pre-line">{record.notes}</span>
            </Detail>
          )}
        </SummaryCard>
        <MissingRates currencies={missing} base={base} />
        <MonthlyCard lines={lines} today={today} currency={base} />
        <EntriesCard showPayee={false} entries={list.entries} page={list.page} pages={list.pages} basePath="/payees/view" params={{ name }} />
      </DetailLayout>
    </AppPage>
  );
}
