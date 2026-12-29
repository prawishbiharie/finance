"use client";

import { useId, useState } from "react";
import { useWatch, type FieldValues, type UseFormReturn } from "react-hook-form";

import type { AccountOption } from "@/components/form/money-fields";
import { useFormat } from "@/components/format";
import { Switch } from "@/components/ui/switch";
import { feeOn, offeredFee, withCardFee } from "@/lib/card-fee";
import { parseAmount } from "@/lib/money";
import type { SplitLine } from "@/lib/splits";

/** What a form with this switch holds, next to its own values. */
type PaymentForm = { amount: string; currency: string; accountAmount?: string; categoryId?: string; splits?: SplitLine[] };

/**
 * What the chosen card charges on top of a payment. Off to start with, as many payments have no
 * fee; the form passes what it is about to save through `apply`.
 */
export function useCardFee<T extends FieldValues>(from: UseFormReturn<T>, account: AccountOption | undefined, categories: AccountOption[]) {
  // Each form with this switch keeps these values, whatever else it holds.
  const { control } = from as unknown as UseFormReturn<PaymentForm>;
  const [amount, currency, accountAmount, categoryId, splits] = useWatch({
    control,
    name: ["amount", "currency", "accountAmount", "categoryId", "splits"],
  });
  const [wanted, setWanted] = useState(false);
  const fee = offeredFee(account, categories, splits?.length ? splits.map((line) => line.categoryId) : [categoryId]);
  const on = wanted && fee !== undefined;
  const cardCurrency = account?.currency ?? currency;
  return {
    /** Undefined when there is none to offer. */
    fee,
    on,
    setOn: setWanted,
    /** What the card pays without the fee: in its own currency, when that was asked for. */
    amount: cardCurrency !== currency && accountAmount !== undefined ? accountAmount : amount,
    currency: cardCurrency !== currency && accountAmount !== undefined ? cardCurrency : currency,
    apply: <V extends PaymentForm>(values: V) => (on ? withCardFee(values, fee, values.currency, cardCurrency) : values),
  };
}

/** The fee on offer, and what the card pays without it. */
type OfferedFee = Pick<ReturnType<typeof useCardFee>, "fee" | "on" | "amount" | "currency"> & { setOn: (on: boolean) => void };

export function CardFeeSwitch({ card, onChange }: { card: OfferedFee; onChange?: (on: boolean) => void }) {
  const format = useFormat();
  const id = useId();
  const { fee, on, setOn, currency } = card;
  if (!fee) return null;
  const amount = parseAmount(card.amount ?? "", currency);
  const extra = amount === null ? 0n : feeOn(amount, fee.percent, currency);
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="text-sm leading-none font-medium">
          Add {format.percent(Number(fee.percent), { digits: 4 })} card fee
        </label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {amount === null || extra === 0n
            ? "Comes on top of the amount."
            : on
              ? `${format.money(extra, currency)}${fee.category ? ` under ${fee.category.name}` : ""}, so ${format.money(amount + extra, currency)} in all.`
              : `${format.money(extra, currency)} on top of the amount.`}
        </p>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={on}
        onCheckedChange={(next) => {
          setOn(next);
          onChange?.(next);
        }}
      />
    </div>
  );
}
