"use client";

import { useController, type Control, type FieldValues, type Path } from "react-hook-form";

import { useFormat } from "@/components/format";
import { Switch } from "@/components/ui/switch";
import { coveredByBalance, includedByDefault } from "@/lib/opening";
import type { AccountOption } from "@/components/form/money-fields";

/** Says that a date falls inside an account's stated balance, and asks whether that includes it. */
export function OpeningBalanceSwitch({
  title,
  checked,
  onChange,
  many,
}: {
  title: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  many?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border p-3 text-sm">
      <div className="font-medium">{title}</div>
      <label className="mt-2 flex items-center gap-2">
        <Switch checked={checked} onCheckedChange={onChange} />
        That balance already includes {many ? "them" : "it"}
      </label>
      <p className="mt-1 text-muted-foreground">
        {checked
          ? "Today’s balance stays the same."
          : `Today’s balance changes by ${many ? "these amounts" : "this amount"}.`}
      </p>
    </div>
  );
}

/** The switch as a form field: shown only when `date` is covered by one of the accounts. */
export function OpeningBalanceField<T extends FieldValues>({
  control,
  name,
  accounts,
  date,
}: {
  control: Control<T>;
  name: Path<T>;
  accounts: (AccountOption | undefined)[];
  date: string | undefined;
}) {
  const format = useFormat();
  const { field } = useController({ control, name });
  const covered = coveredByBalance(accounts, date);
  if (covered.length === 0) return null;
  return (
    <OpeningBalanceSwitch
      title={covered.map((account) => (
        <p key={account.id}>
          {date === account.balanceDate
            ? `You set the balance of ${account.name} on this same day.`
            : `The balance of ${account.name} was set later, on ${format.date(account.balanceDate!)}.`}
        </p>
      ))}
      checked={field.value ?? includedByDefault(accounts, date)}
      onChange={field.onChange}
    />
  );
}
