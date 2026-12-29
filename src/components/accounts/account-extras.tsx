import Link from "next/link";
import { use } from "react";

import { AccountNumber } from "@/components/accounts/account-number";
import { Detail, DetailList } from "@/components/detail-page";
import { Money, MoneyList } from "@/components/money";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EditOnly } from "@/components/workspace";
import { cardNetworks, detailLabel, detailsOf } from "@/lib/account-details";
import { accountKinds } from "@/lib/accounts";
import { addDays, type IsoDate } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import type { movementPeriod } from "@/lib/ranges";
import { getFormat } from "@/server/format";
import { accountMovements, type AccountWithBalance, type Amounts } from "@/server/queries";

type Facts = {
  account: AccountWithBalance;
  lastCheck?: { date: IsoDate; off: bigint };
  lastActivity?: IsoDate;
  /** What is dated after today, on Payables and Receivables. */
  ahead: Amounts;
};

/** What is on an account besides its balance: the side column of its page. */
export async function AccountExtras({
  workspaceId,
  account,
  today,
  period,
  ...facts
}: Facts & {
  workspaceId: string;
  today: IsoDate;
  /** The days whose money in and out is shown; the whole of them adds up to the balance. */
  period?: ReturnType<typeof movementPeriod>;
}) {
  const format = await getFormat();
  const moved = period && (await accountMovements(workspaceId, account.id, { after: addDays(period.from, -1), until: today }));
  const debt = account.type === "liability";
  const currency = account.currency ?? "";

  return (
    <>
      {moved && (
        <Card>
          <CardHeader>
            <CardTitle>{debt ? "Paid back and added" : "Money in and out"}</CardTitle>
            <CardDescription>
              {format.date(period.from)} to {format.date(today)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList>
              {moved.opening !== 0n && (
                <Movement label="Opening balance">
                  <Money value={moved.opening} currency={currency} sign="exceptZero" />
                </Movement>
              )}
              <Movement label={debt ? "Paid back" : "In"}>
                <Money value={moved.in} currency={currency} sign="exceptZero" tone="flow" />
              </Movement>
              <Movement label={debt ? "Added" : "Out"}>
                <Money value={-moved.out} currency={currency} sign="exceptZero" />
              </Movement>
              <Movement label={period.whole ? "Balance" : "Change"}>
                <Money value={moved.opening + moved.in - moved.out} currency={currency} sign={period.whole ? "auto" : "exceptZero"} className="font-medium" />
              </Movement>
            </DetailList>
          </CardContent>
        </Card>
      )}
      <DetailsCard account={account} {...facts} />
    </>
  );
}

/** A label with its amount at the end of the row. */
function Movement({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The facts about an account: its bank, its card, when it was last checked. */
function DetailsCard({ account, lastCheck, lastActivity, ahead }: Facts) {
  const format = use(getFormat());
  const money = accountKinds[account.kind].group === "money";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <DetailList className="-my-2.5">
          <Detail label="Currency">{account.currency ?? "Any"}</Detail>
          {detailsOf(account.kind).map((key) => {
            const value = account.details?.[key];
            if (!value) return null;
            return (
              <Detail key={key} label={detailLabel(key, account.kind)}>
                {key === "accountNumber" ? (
                  <AccountNumber masked value={value} />
                ) : key === "cardNetwork" ? (
                  (cardNetworks.find((network) => network.value === value)?.label ?? value)
                ) : key === "creditLimit" || key === "lowBalance" || key === "originalAmount" || key === "monthlyPayment" ? (
                  <Money value={parseAmount(value) ?? 0n} currency={account.currency ?? ""} />
                ) : key === "endDate" ? (
                  format.date(value)
                ) : key === "interestRate" || key === "cardFee" ? (
                  `${format.decimal(value)}%`
                ) : (
                  <span className="whitespace-pre-line">{value}</span>
                )}
              </Detail>
            );
          })}
          {money && (
            <Detail label="Reconciled">
              {lastCheck ? format.date(lastCheck.date) : "Never"}
              {lastCheck && lastCheck.off !== 0n && (
                <EditOnly fallback={<span className="block text-destructive">No longer matches</span>}>
                  <Link href={`/accounts/${account.id}/reconcile?date=${lastCheck.date}`} className="block text-destructive underline underline-offset-4">
                    No longer matches, see why
                  </Link>
                </EditOnly>
              )}
            </Detail>
          )}
          {!money && ahead.size > 0 && (
            <Detail label="Dated ahead, not counted yet">
              <MoneyList amounts={ahead} />
            </Detail>
          )}
          {lastActivity && <Detail label="Last activity">{format.date(lastActivity)}</Detail>}
        </DetailList>
      </CardContent>
    </Card>
  );
}
