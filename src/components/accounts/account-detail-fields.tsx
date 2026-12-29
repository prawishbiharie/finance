"use client";

import { useState } from "react";
import { useWatch, type Control, type FieldErrors, type FieldValues, type UseFormRegister, type UseFormSetValue } from "react-hook-form";

import { SelectField, TextareaField, TextField } from "@/components/form/fields";
import { IsoDateField } from "@/components/form/money-fields";
import { SuggestField } from "@/components/form/suggest-field";
import { useFormat } from "@/components/format";
import { cardNetworks, detailLabel, detailsOf, type DetailKey } from "@/lib/account-details";

const placeholders: Partial<Record<DetailKey, string>> = {
  last4: "1234",
  expiry: "08/29",
  interestRate: "4.5",
  cardFee: "0.90",
  creditLimit: "0.00",
  lowBalance: "0.00",
  originalAmount: "0.00",
  monthlyPayment: "0.00",
  statementDay: "25",
  dueDay: "15",
};
/** Details that are a number with decimals, saved with a point. */
export const decimalDetails: DetailKey[] = ["interestRate", "cardFee", "creditLimit", "lowBalance", "originalAmount", "monthlyPayment"];
const digits: DetailKey[] = ["last4", "statementDay", "dueDay"];
const wide: DetailKey[] = ["institution", "notes"];
/** What a bank account only has with a debit card. */
const debitCard: DetailKey[] = ["last4", "expiry", "cardFee"];

/** The bank, card or loan fields an account of `kind` has, under `details.*` in the form. */
export function AccountDetailFields<T extends FieldValues>({
  control,
  register,
  setValue,
  errors,
  kind,
  skip = [],
  banks,
}: {
  control: Control<T>;
  register: UseFormRegister<T>;
  setValue: UseFormSetValue<T>;
  errors: FieldErrors<T>;
  kind: string;
  /** Fields the form asks for elsewhere. */
  skip?: DetailKey[];
  /** What the bank dropdown offers (`bankOptions`). */
  banks: string[];
}) {
  const format = useFormat();
  // Each account form keeps these under `details`, whatever else it holds.
  const form = control as unknown as Control<FieldValues>;
  const input = register as unknown as UseFormRegister<FieldValues>;
  const set = setValue as unknown as UseFormSetValue<FieldValues>;
  const problems = errors.details as Partial<Record<DetailKey, { message?: string }>> | undefined;
  // Any detail of the card means there is one. Then its fields stay, also while one is being emptied.
  const card = useWatch({ control: form, name: ["cardNetwork", ...debitCard].map((key) => `details.${key}`) });
  const [hasCard, setHasCard] = useState(false);
  if (!hasCard && card.some(Boolean)) setHasCard(true);
  const fields = detailsOf(kind).filter((key) => !skip.includes(key) && (kind !== "bank" || hasCard || !debitCard.includes(key)));

  function pickDebitCard(network: string) {
    setHasCard(network !== "");
    // Nothing of a card that is no longer there may be saved, hidden.
    if (!network) for (const key of debitCard) set(`details.${key}`, "", { shouldDirty: true });
  }

  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {fields.map((key) => {
        const name = `details.${key}`;
        const label = detailLabel(key, kind);
        const className = wide.includes(key) ? "sm:col-span-2" : undefined;
        return (
          <div key={key} className={className}>
            {key === "institution" ? (
              <SuggestField control={form} name={name} label={label} options={banks} />
            ) : key === "cardNetwork" && kind === "bank" ? (
              <SelectField
                control={form}
                name={name}
                label={label}
                items={[{ value: "", label: "No debit card" }, ...cardNetworks]}
                placeholder={hasCard ? "Choose…" : "No debit card"}
                onPick={pickDebitCard}
              />
            ) : key === "cardNetwork" ? (
              <SelectField control={form} name={name} label={label} items={cardNetworks} placeholder="Choose…" />
            ) : key === "endDate" ? (
              <IsoDateField control={form} name={name} label={label} placeholder="Not set" />
            ) : key === "notes" ? (
              <TextareaField label={label} rows={2} error={problems?.notes?.message} {...input(name)} />
            ) : (
              <TextField
                label={label}
                autoComplete="off"
                inputMode={decimalDetails.includes(key) ? "decimal" : digits.includes(key) ? "numeric" : undefined}
                maxLength={key === "last4" ? 4 : undefined}
                placeholder={decimalDetails.includes(key) ? format.decimal(placeholders[key]!) : placeholders[key]}
                error={problems?.[key]?.message}
                {...input(name)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
