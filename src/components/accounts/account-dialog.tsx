"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useController, useFieldArray, useForm, useWatch, type Resolver } from "react-hook-form";

import { AccountDetailFields } from "@/components/accounts/account-detail-fields";
import { IconPicker } from "@/components/accounts/icon-picker";
import { FormError, SelectField, TextField } from "@/components/form/fields";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger, useDialogForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { toIso } from "@/lib/dates";
import { detailKeys, detailsOf, multiCurrencyKinds } from "@/lib/account-details";
import { accountKinds, categoryKinds, moneyKinds } from "@/lib/accounts";
import { createAccount } from "@/server/actions";
import { accountSchema, type AccountInput } from "@/lib/schemas";
import { CurrencyField, IsoDateField } from "@/components/form/money-fields";
import { useCanEdit } from "@/components/workspace";

const kindItems = (kinds: readonly (keyof typeof accountKinds)[]) =>
  kinds.map((kind) => ({ value: kind, label: `${accountKinds[kind].label} · ${accountKinds[kind].description}` }));

const variants = {
  account: {
    items: kindItems(moneyKinds),
    defaultKind: "bank",
    title: "Add account",
    description: "A bank account, card, savings or loan, with what is in it (or owed) today.",
    button: "Add account",
  },
  category: {
    items: kindItems(categoryKinds),
    defaultKind: "expense",
    title: "Add category",
    description: "Group what you spend or earn, e.g. Groceries or Salary.",
    button: "Add category",
  },
} as const;

type AccountFormProps = {
  banks?: string[];
  variant?: keyof typeof variants;
  baseCurrency: string;
  currencies: string[];
};

/** New money account (with an opening balance) or new income/expense category. */
export function AccountDialog({ trigger, ...props }: AccountFormProps & { trigger?: React.ReactElement }) {
  const canEdit = useCanEdit();
  const config = variants[props.variant ?? "account"];
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button>
              <Plus className="size-4" /> {config.button}
            </Button>
          )
        }
      />
      <DialogContent className="max-w-lg">
        <DialogTitle>{config.title}</DialogTitle>
        <DialogDescription>{config.description}</DialogDescription>
        {/* Mounted with the dialog, so every time it opens it starts afresh. */}
        <AccountForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AccountForm({ variant = "account", baseCurrency, currencies, banks = [], onDone }: AccountFormProps & { onDone: () => void }) {
  const format = useFormat();
  const config = variants[variant];
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<AccountInput>({
    resolver: zodResolver(accountSchema) as Resolver<AccountInput>,
    defaultValues: {
      name: "",
      kind: config.defaultKind,
      currency: baseCurrency,
      openingBalance: "",
      openingDate: "",
      details: Object.fromEntries(detailKeys.map((key) => [key, ""])),
      others: [],
      // The kind's own. Named here, or the picker would count as a change nobody made.
      icon: undefined,
    },
  });
  useDialogForm({ dirty: isDirty, busy: isSubmitting });
  const { field: icon } = useController({ control, name: "icon" });
  const kind = useWatch({ control, name: "kind" }) as keyof typeof accountKinds;
  const [opening, chosenCurrency] = useWatch({ control, name: ["openingBalance", "currency"] });
  const isMoney = accountKinds[kind]?.group === "money";
  const isLiability = accountKinds[kind]?.type === "liability";
  const several = multiCurrencyKinds.includes(kind);
  const others = useFieldArray({ control, name: "others" });
  const clearOthers = others.replace;

  // What another type of account had filled in must not stay behind, hidden.
  useEffect(() => {
    const own = detailsOf(kind);
    for (const key of detailKeys) if (!own.includes(key)) setValue(`details.${key}`, "");
    if (!multiCurrencyKinds.includes(kind)) clearOthers([]);
    clearErrors("details");
  }, [kind, setValue, clearErrors, clearOthers]);

  async function onSubmit(values: AccountInput) {
    setServerError(undefined);
    const result = await createAccount(values);
    if (!result.ok) return setServerError(result.error);
    toast.success(variant === "category" ? "Category added" : values.others?.length ? "Accounts added" : "Account added");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
      <SelectField control={control} name="kind" label="Type" items={config.items} />
      {isMoney && detailsOf(kind).includes("institution") && (
        <AccountDetailFields banks={banks} control={control} register={register} setValue={setValue} errors={errors} kind={kind} skip={detailsOf(kind).filter((key) => key !== "institution")} />
      )}
      <TextField
        label="Name"
        placeholder={isMoney ? "Filled in from the bank if left empty" : "Groceries"}
        autoComplete="off"
        error={errors.name?.message}
        {...register("name")}
      />
      {!isMoney && <IconPicker value={icon.value} onChange={icon.onChange} />}
      {isMoney && (
        <div className="grid gap-4 sm:grid-cols-2">
          <CurrencyField control={control} name="currency" label="Currency" preferred={currencies} />
          <TextField
            label={isLiability ? "Currently owed" : "Current balance"}
            inputMode="decimal"
            autoComplete="off"
            placeholder={format.decimal("0.00")}
            description={format.amountHint(opening, chosenCurrency) ?? "Booked as an opening balance"}
            error={errors.openingBalance?.message}
            {...register("openingBalance")}
          />
          <IsoDateField control={control} name="openingDate" label="Balance on" placeholder="Today" max={toIso(new Date())} />
          {several && (
            <TextField label="Account number" autoComplete="off" error={errors.details?.accountNumber?.message} {...register("details.accountNumber")} />
          )}
        </div>
      )}
      {isMoney && several && (
        <>
          {others.fields.map((line, i) => (
            <fieldset key={line.id} className="grid gap-4 rounded-lg border border-border p-3 sm:grid-cols-2">
              <legend className="sr-only">Another currency</legend>
              <CurrencyField control={control} name={`others.${i}.currency`} label="Currency" preferred={currencies} />
              <TextField label="Current balance" inputMode="decimal" autoComplete="off" placeholder={format.decimal("0.00")} error={errors.others?.[i]?.openingBalance?.message} {...register(`others.${i}.openingBalance`)} />
              <TextField label="Account number" autoComplete="off" error={errors.others?.[i]?.accountNumber?.message} {...register(`others.${i}.accountNumber`)} />
              <Button type="button" variant="ghost" className="self-end justify-self-end" onClick={() => others.remove(i)}>
                Remove
              </Button>
            </fieldset>
          ))}
          {others.fields.length < 5 && (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={() => others.append({ currency: "", openingBalance: "", accountNumber: "" }, { focusName: `others.${others.fields.length}.currency` })}
            >
              <Plus className="size-4" /> Also in another currency
            </Button>
          )}
        </>
      )}
      {isMoney && (
        <AccountDetailFields key={kind} banks={banks} control={control} register={register} setValue={setValue} errors={errors} kind={kind} skip={["institution", ...(several ? (["accountNumber"] as const) : [])]} />
      )}
      <FormError message={serverError} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="outline" onClick={onDone} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : config.button}
        </Button>
      </DialogFooter>
    </form>
  );
}
