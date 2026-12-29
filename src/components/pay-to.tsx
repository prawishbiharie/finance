import { AccountNumber } from "@/components/accounts/account-number";
import type { PayTo as PayToDetails } from "@/lib/payees";

/** Where to pay a payee: the bank, and the account number to copy into your own bank's app. */
export function PayTo({ bank, accountNumber }: PayToDetails) {
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      {bank}
      <AccountNumber value={accountNumber} />
    </span>
  );
}

/** The same as a line in a form that records a payment. */
export function PayToLine(details: PayToDetails) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm">
      <span className="text-muted-foreground">Pay to</span>
      <PayTo {...details} />
    </div>
  );
}
