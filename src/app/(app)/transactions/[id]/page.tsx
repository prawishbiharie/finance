import { CalendarSync, Check, ChevronDown, Repeat, Undo2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Fragment } from "react";

import { ItemHistory } from "@/components/audit/item-history";
import { AddTransactionButton } from "@/components/transactions/add-transaction-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/accordion";
import { Detail, DetailLayout, SummaryCard } from "@/components/detail-page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Format } from "@/lib/format";
import { getFormat } from "@/server/format";
import { storageEnabled } from "@/server/s3";
import type { AccountKind } from "@/db/schema";
import { accountKinds, categoryIcon } from "@/lib/accounts";
import { EntryAttachments } from "@/components/transactions/attachments";
import { EntryActions, UndoPaymentButton } from "@/components/transactions/entry-actions";
import { Money } from "@/components/money";
import { PayTo } from "@/components/pay-to";
import { SettleDialog } from "@/components/bills/settle-dialog";
import { StatusBadge } from "@/components/bills/bill-status";
import { AppPage } from "@/components/layout/app-page";
import { OpeningDateButton } from "@/components/accounts/opening-date-button";
import { TagChip } from "@/components/tag-chip";
import { EntryAmount } from "@/components/transactions/entry-list";
import { editableKinds, refundableKinds, refundDefaults } from "@/components/transactions/record-defaults";
import { EditOnly } from "@/components/workspace";
import { dueLabel, entryKinds, settlementKinds } from "@/lib/labels";
import { fromUnits, toUnits } from "@/lib/money";
import { payeeHref } from "@/lib/payees";
import { itemTitle } from "@/server/page-title";
import { accountOptions, documentPayments, getEntry, payTo, requireFinance, type DocumentPayment } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/transactions/[id]">) {
  return itemTitle("transaction", (await params).id, "Transaction");
}

const abs = (units: bigint) => (units < 0n ? -units : units);

/** What the Undo button of one payment (or receipt) says, and what its confirmation explains. */
function undoTexts(payment: DocumentPayment, document: { kind: "payable" | "receivable"; currency: string }, payments: DocumentPayment[], format: Format) {
  const amount = format.money(payment.amount, document.currency);
  const fees = payment.fees.map((fee) => `${format.money(fee.units, fee.currency)} card fee`).join(" and the ");
  const date = format.date(payment.date);
  const account = payment.accountName;
  const state = payments.length > 1 ? "partly paid" : "unpaid";
  return document.kind === "payable"
    ? {
        label: `Undo the payment of ${amount} on ${date}`,
        title: "Undo this payment?",
        description: `${amount} paid from ${account} on ${date} is removed${fees && `, and the ${fees} with it`}: ${account} gets it back and the bill shows as ${state} again.`,
        done: "Payment undone",
      }
    : {
        label: `Undo the receipt of ${amount} on ${date}`,
        title: "Undo this receipt?",
        description: `${amount} received in ${account} on ${date} is removed from ${account}, and the invoice shows as ${state} again.`,
        done: "Receipt undone",
      };
}

/** Links to accounts or categories, comma-separated. */
function AccountLinks({
  accounts,
}: {
  accounts: { accountId: string; accountName: string; accountKind?: AccountKind; accountIcon?: string | null }[];
}) {
  return accounts.map((account, index) => (
    <Fragment key={account.accountId}>
      {index > 0 && ", "}
      <Link href={`/accounts/${account.accountId}`} className="underline-offset-4 hover:underline">
        {account.accountKind && accountKinds[account.accountKind].group === "category" && (
          <span aria-hidden="true">{categoryIcon(account.accountIcon, account.accountKind)} </span>
        )}
        {account.accountName}
      </Link>
    </Fragment>
  ));
}

export default async function TransactionPage({ params }: PageProps<"/transactions/[id]">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const { id } = await params;
  const detail = await getEntry(workspaceId, id, today);
  if (!detail) notFound();

  const { entry, postings, document, createsDocument, attachments } = detail;
  // A payment of a bill or invoice is shown inside it, not on a page of its own.
  if (settlementKinds.includes(entry.kind)) {
    redirect(document?.entryId ? `/transactions/${document.entryId}` : "/upcoming?view=bills");
  }
  const unpaid = document && document.outstanding > 0n;
  const [payments, accounts, details] = await Promise.all([
    document ? documentPayments(workspaceId, document.id) : [],
    unpaid ? accountOptions(workspaceId) : undefined,
    unpaid && document.kind === "payable" ? payTo(workspaceId) : undefined,
  ]);
  const payee = document && details?.[document.counterparty.toLowerCase()];
  const editable = (editableKinds as readonly string[]).includes(entry.kind);
  const kind = entryKinds[entry.kind];
  // Category lines, largest first: more than one means the transaction is split.
  const categories = postings
    .filter((p) => p.accountType === "expense" || p.accountType === "income")
    .sort((a, b) => (abs(toUnits(b.amount)) > abs(toUnits(a.amount)) ? 1 : -1));
  const payable = document?.kind === "payable";
  const moneyLines = postings.filter((p) => accountKinds[p.accountKind].group === "money");
  // A bill's money account comes from its payments, each listed once.
  const paidVia = [...new Map(payments.map((p) => [p.accountId, p])).values()];
  const from = moneyLines.filter((p) => toUnits(p.amount) < 0n);
  const to = moneyLines.filter((p) => toUnits(p.amount) > 0n);
  const partlyPaid = document && document.outstanding > 0n && document.outstanding < document.total;
  const recurrable = ["expense", "income", "payable", "receivable"].includes(entry.kind);
  const refund = (refundableKinds as readonly string[]).includes(entry.kind) ? refundDefaults(detail) : undefined;
  const refunded = detail.refunds.reduce((sum, r) => sum + r.total, 0n);
  // The bookkeeping lines: the transaction's own, then each payment's under its own heading.
  const lineGroups = [
    { key: entry.id, heading: payments.length > 0 ? `${kind.label} · ${format.date(entry.date)}` : undefined, postings },
    ...payments.map((payment) => ({
      key: payment.entryId,
      heading: `${payable ? "Paid" : "Received"} · ${format.date(payment.date)}`,
      postings: payment.postings,
    })),
  ];

  return (
    <AppPage
      section={{ label: "Transactions", href: "/transactions" }}
      title={entry.description}
      ownTitle
      actions={
        <EntryActions
          entryId={entry.id}
          editable={editable}
          deleteWarning={
            [
              createsDocument && payments.length > 0
                ? `The ${payments.length} payment${payments.length === 1 ? "" : "s"} recorded against it ${payments.length === 1 ? "is" : "are"} deleted too${payments.some((p) => p.fees.length > 0) ? ", with the card fees" : ""}.`
                : "",
              detail.refunds.length > 0
                ? `The ${format.money(refunded, entry.currency)} refunded from it is kept, as ${detail.refunds.length === 1 ? "a refund" : "refunds"} no longer linked to an expense.`
                : "",
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
      }
    >
      <DetailLayout
        side={
          <>
            <Card>
              <CardHeader>
                <CardTitle>Receipts and documents</CardTitle>
              </CardHeader>
              <CardContent>
                <EntryAttachments entryId={entry.id} files={attachments} storageEnabled={storageEnabled} />
              </CardContent>
            </Card>

            {entry.notes && (
              <Card>
                <CardHeader>
                  <CardTitle>Notes</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm break-words whitespace-pre-wrap">{entry.notes}</p>
                </CardContent>
              </Card>
            )}
          </>
        }
      >
        <SummaryCard
          title={entry.description}
          subtitle={
            entry.counterparty && (
              <Link href={payeeHref(entry.counterparty)} className="underline-offset-4 hover:underline">
                {entry.counterparty}
              </Link>
            )
          }
          avatar={entry.counterparty ?? undefined}
          figure={<EntryAmount entry={{ ...detail, kind: entry.kind, currency: entry.currency }} />}
          badge={createsDocument && document && <StatusBadge status={document.status} />}
          actions={
            (accounts || entry.recurringId || recurrable || refund || entry.kind === "opening") && (
              <>
                {accounts && document && (
                  <SettleDialog
                    document={{
                      id: document.id,
                      kind: document.kind,
                      description: document.description,
                      counterparty: document.counterparty,
                      currency: document.currency,
                      outstanding: fromUnits(document.outstanding),
                      issueDate: document.issueDate,
                      payTo: payee,
                    }}
                    accounts={accounts}
                    today={today}
                    storageEnabled={storageEnabled}
                    trigger={
                      <Button size="sm">
                        <Check className="size-4" /> {payable ? "Mark paid" : "Mark received"}
                      </Button>
                    }
                  />
                )}
                {entry.recurringId ? (
                  <Button variant="outline" size="sm" render={<Link href={`/recurring/${entry.recurringId}`} />}>
                    <CalendarSync className="size-4" /> View recurring
                  </Button>
                ) : recurrable ? (
                  <EditOnly>
                    <Button variant="outline" size="sm" render={<Link href={`/recurring?new=1&from=${entry.id}`} />}>
                      <Repeat className="size-4" /> Make recurring
                    </Button>
                  </EditOnly>
                ) : null}
                {entry.kind === "opening" && <OpeningDateButton entryId={entry.id} date={detail.balanceDate ?? entry.date} today={today} />}
                {refund && (
                  <AddTransactionButton
                    variant="outline"
                    size="sm"
                    request={{ type: "refund", flowDefaults: refund, description: `For “${entry.description}”` }}
                  >
                    <Undo2 className="size-4" /> Record refund
                  </AddTransactionButton>
                )}
              </>
            )
          }
        >
          <Detail label="Type">{kind.label}</Detail>
          <Detail label="Date">{format.date(entry.date)}</Detail>
          {categories.length === 1 && (
            <Detail label="Category">
              <AccountLinks accounts={categories} />
            </Detail>
          )}
          {categories.length > 1 && (
            <Detail label={`Split (${categories.length})`}>
              <ul className="flex flex-col gap-1">
                {categories.map((p) => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <AccountLinks accounts={[p]} />
                    <Money value={abs(toUnits(p.amount))} currency={p.currency} className="tabular-nums" />
                  </li>
                ))}
              </ul>
            </Detail>
          )}
          {entry.kind === "transfer" && (
            <>
              <Detail label="From">
                <AccountLinks accounts={from} />
              </Detail>
              <Detail label="To">
                <AccountLinks accounts={to} />
              </Detail>
            </>
          )}
          {entry.kind !== "transfer" && moneyLines.length > 0 && (
            <Detail label={entry.kind === "expense" ? "Paid from" : entry.kind === "income" ? "Received in" : entry.kind === "refund" ? "Refunded to" : "Account"}>
              <AccountLinks accounts={moneyLines} />
            </Detail>
          )}
          {createsDocument && paidVia.length > 0 && (
            <Detail label={payable ? "Paid from" : "Received in"}>
              <AccountLinks accounts={paidVia} />
            </Detail>
          )}
          {document?.dueDate && (
            <Detail label="Due">
              {format.date(document.dueDate)}
              {document.status !== "paid" && (
                <span className={document.status === "overdue" ? "text-destructive" : "text-muted-foreground"}>
                  {" · "}
                  {dueLabel(document.dueIn)}
                </span>
              )}
            </Detail>
          )}
          {payee && (
            <Detail label="Pay to">
              <PayTo {...payee} />
            </Detail>
          )}
          {partlyPaid && (
            <Detail label="Still unpaid">
              <Money value={document.outstanding} currency={document.currency} /> of{" "}
              <Money value={document.total} currency={document.currency} />
            </Detail>
          )}
          {document?.reference && <Detail label="Reference">{document.reference}</Detail>}
          {detail.feeOf && (
            <Detail label="Card fee on">
              <Link href={`/transactions/${detail.feeOf.entryId}`} className="underline-offset-4 hover:underline">
                {detail.feeOf.description}
              </Link>
            </Detail>
          )}
          {detail.refundOf && (
            <Detail label="Refund of">
              <Link href={`/transactions/${detail.refundOf.id}`} className="underline-offset-4 hover:underline">
                {detail.refundOf.description}
              </Link>{" "}
              <span className="text-muted-foreground">· {format.date(detail.refundOf.date)}</span>
            </Detail>
          )}
          {detail.refunds.length > 0 && (
            <Detail label="Refunded">
              <ul className="flex flex-col gap-1">
                {detail.refunds.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3">
                    <Link href={`/transactions/${r.id}`} className="underline-offset-4 hover:underline">
                      {format.date(r.date)}
                    </Link>
                    <Money value={r.total} currency={r.currency} className="tabular-nums" />
                  </li>
                ))}
                {refunded < detail.total && (
                  <li className="flex justify-between gap-3 text-muted-foreground">
                    <span>Not refunded</span>
                    <Money value={detail.total - refunded} currency={entry.currency} className="tabular-nums" />
                  </li>
                )}
              </ul>
            </Detail>
          )}
          {detail.tags.length > 0 && (
            <Detail label="Tags">
              <span className="flex flex-wrap gap-1.5">
                {detail.tags.map((tag) => (
                  <Link
                    key={tag.id}
                    href={`/tags/${tag.id}`}
                    className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <TagChip name={tag.name} color={tag.color} className="hover:bg-accent" />
                  </Link>
                ))}
              </span>
            </Detail>
          )}
        </SummaryCard>

        {document && payments.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>{payable ? "Payments" : "Received"}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border text-sm">
                {payments.map((payment) => (
                  <li key={payment.entryId} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="flex min-w-0 flex-col">
                      <span>{format.date(payment.date)}</span>
                      <Link
                        href={`/accounts/${payment.accountId}`}
                        className="truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {payable ? "From" : "Into"} {payment.accountName}
                      </Link>
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="flex flex-col items-end">
                        <Money value={payment.amount} currency={document.currency} />
                        {payment.money.currency !== document.currency && (
                          <Money value={payment.money.amount} currency={payment.money.currency} className="text-xs text-muted-foreground" />
                        )}
                        {payment.fees.map((fee) => (
                          <Link
                            key={fee.entryId}
                            href={`/transactions/${fee.entryId}`}
                            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                          >
                            + <Money value={fee.units} currency={fee.currency} /> card fee
                          </Link>
                        ))}
                      </span>
                      <UndoPaymentButton entryId={payment.entryId} {...undoTexts(payment, document, payments, format)} />
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <Card>
          <Collapsible>
            <CollapsibleTrigger className="group flex w-full justify-between gap-3 rounded-xl p-5 text-base font-semibold">
              Bookkeeping
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-180" />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <CardContent className="flex flex-col gap-3">
                <p className="text-muted-foreground">
                  The double-entry lines behind this transaction{payments.length > 0 ? ` and its ${payable ? "payments" : "receipts"}` : ""}.
                  Debits and credits always balance.
                </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lineGroups.map((group) => (
                  <Fragment key={group.key}>
                    {group.heading && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={3} className="pt-4 text-xs font-medium text-muted-foreground">
                          {group.heading}
                        </TableCell>
                      </TableRow>
                    )}
                    {group.postings.map((p) => {
                      const amount = toUnits(p.amount);
                      const value = (
                        <span className="flex flex-col items-end">
                          <Money value={amount < 0n ? -amount : amount} currency={p.currency} />
                          {p.currency !== entry.currency && (
                            <Money
                              value={toUnits(p.weight) < 0n ? -toUnits(p.weight) : toUnits(p.weight)}
                              currency={entry.currency}
                              className="text-xs text-muted-foreground"
                            />
                          )}
                        </span>
                      );
                      return (
                        <TableRow key={p.id}>
                          <TableCell>
                            <Link href={`/accounts/${p.accountId}`} className="hover:underline">
                              {p.accountName}
                            </Link>
                            <span className="block text-xs text-muted-foreground">{accountKinds[p.accountKind].label}</span>
                          </TableCell>
                          <TableCell className="text-right">{amount > 0n ? value : null}</TableCell>
                          <TableCell className="text-right">{amount < 0n ? value : null}</TableCell>
                        </TableRow>
                      );
                    })}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
              </CardContent>
            </CollapsiblePanel>
          </Collapsible>
        </Card>

        <Card>
          <Collapsible>
            <CollapsibleTrigger className="group flex w-full justify-between gap-3 rounded-xl p-5 text-base font-semibold">
              History
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-180" />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <CardContent className="-mt-2.5">
                <ItemHistory workspaceId={workspaceId} id={entry.id} createdAt={entry.createdAt} timeZone={settings.timeZone} />
              </CardContent>
            </CollapsiblePanel>
          </Collapsible>
        </Card>
      </DetailLayout>
    </AppPage>
  );
}
