"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { CardFeeSwitch } from "@/components/form/card-fee-switch";
import { FormError, TextField } from "@/components/form/fields";
import { OpeningBalanceField } from "@/components/form/opening-balance";
import { FileUpload } from "@/components/files/file-upload";
import { useUploads } from "@/components/files/use-uploads";
import { useFormat } from "@/components/format";
import { PayToLine } from "@/components/pay-to";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger, useDialogForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { settleDocument } from "@/server/actions";
import { offeredFee } from "@/lib/card-fee";
import { parseAmount } from "@/lib/money";
import type { PayTo } from "@/lib/payees";
import { settleSchemaFor, type SettleInput } from "@/lib/schemas";
import { AccountField, IsoDateField, type AccountOption } from "@/components/form/money-fields";
import { useCanEdit } from "@/components/workspace";

export type SettleTarget = {
  id: string;
  kind: "payable" | "receivable";
  description: string;
  counterparty: string;
  currency: string;
  /** Decimal string. */
  outstanding: string;
  /** The bill's or invoice's own date (ISO): the earliest day it can be paid or received. */
  issueDate: string;
  /** Where to pay a bill, when that is known. */
  payTo?: PayTo;
};

type SettleProps = {
  document: SettleTarget;
  accounts: { money: AccountOption[]; expense: AccountOption[] };
  today: string;
  storageEnabled: boolean;
};

/**
 * Mark a bill paid or an invoice received, in full or in part. The payment shows inside the bill
 * (it is not a transaction of its own), and files added here are attached to the bill. A card's fee
 * on top does become one, deleted with the payment.
 */
export function SettleDialog({ trigger, ...props }: SettleProps & { trigger: React.ReactElement }) {
  const format = useFormat();
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  const { document } = props;
  if (!canEdit) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-w-lg">
        <DialogTitle>{document.kind === "payable" ? "Mark as paid" : "Mark as received"}</DialogTitle>
        <DialogDescription>
          {document.description} · {document.counterparty}. Still unpaid:{" "}
          <span className="font-medium text-foreground">{format.money(document.outstanding, document.currency)}</span>
        </DialogDescription>
        {/* Mounted with the dialog, so every time it opens it starts afresh. */}
        <SettleForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SettleForm({ document, accounts, today, storageEnabled, onDone }: SettleProps & { onDone: () => void }) {
  const format = useFormat();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const uploads = useUploads();
  const payable = document.kind === "payable";
  // Prefer an account in the item's own currency.
  const sameCurrency = accounts.money.filter((a) => a.currency === document.currency);

  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SettleInput>({
    resolver: zodResolver(settleSchemaFor(document)) as Resolver<SettleInput>,
    defaultValues: {
      documentId: document.id,
      amount: format.input(document.outstanding),
      accountId: sameCurrency.length === 1 ? sameCurrency[0].id : "",
      accountAmount: "",
      cardFee: false,
      // A bill dated in the future can't be paid today: start on its date instead.
      date: today < document.issueDate ? document.issueDate : today,
      fileIds: [],
      // Undecided. Named here, or its switch would count as a change nobody made.
      inOpening: undefined,
    },
  });
  useDialogForm({ dirty: isDirty || uploads.busy, busy: isSubmitting });
  const [accountId, typed, typedCharge, withFee] = useWatch({ control, name: ["accountId", "amount", "accountAmount", "cardFee"] });
  const date = useWatch({ control, name: "date" });
  const account = accounts.money.find((a) => a.id === accountId);
  const converted = account?.currency && account.currency !== document.currency;
  const fee = payable ? offeredFee(account, accounts.expense, []) : undefined;
  const feeOn = Boolean(withFee && fee);

  async function onSubmit(values: SettleInput) {
    setServerError(undefined);
    const result = await uploads.save((fileIds) => settleDocument({ ...values, cardFee: feeOn, fileIds }));
    if (!result.ok) return setServerError(result.error);
    const full = parseAmount(values.amount) === parseAmount(document.outstanding);
    toast.success(
      payable ? (full ? "Marked as paid" : "Partial payment saved") : full ? "Marked as received" : "Partial receipt saved",
    );
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={`Amount (${document.currency})`}
          inputMode="decimal"
          autoComplete="off"
          description={format.amountHint(typed, document.currency) ?? "Less than the open amount for a partial payment"}
          error={errors.amount?.message}
          {...register("amount")}
        />
        <IsoDateField control={control} name="date" label="Date" min={document.issueDate} max={today} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AccountField control={control} name="accountId" label={payable ? "Paid from" : "Received in"} accounts={accounts.money} />
        {converted && (
          <TextField
            label={`${payable ? "Charged" : "Credited"} in ${account.currency}`}
            inputMode="decimal"
            autoComplete="off"
            description={format.amountHint(typedCharge, account.currency!) ?? (feeOn ? "Without the card fee" : undefined)}
            error={errors.accountAmount?.message}
            {...register("accountAmount")}
          />
        )}
      </div>
      {payable && document.payTo && <PayToLine {...document.payTo} />}
      {fee && (
        <CardFeeSwitch
          card={{
            fee,
            on: feeOn,
            setOn: (on) => setValue("cardFee", on, { shouldDirty: true }),
            amount: (converted ? typedCharge : typed) ?? "",
            currency: account?.currency ?? document.currency,
          }}
        />
      )}
      <OpeningBalanceField control={control} name="inOpening" accounts={[account]} date={date} />
      <FileUpload {...uploads.field} enabled={storageEnabled} />
      <FormError message={serverError} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="outline" onClick={onDone} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting || uploads.uploading}>
          {isSubmitting ? "Saving…" : uploads.uploading ? "Uploading…" : payable ? "Mark as paid" : "Mark as received"}
        </Button>
      </DialogFooter>
    </form>
  );
}
