"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { AccountDetailFields, decimalDetails } from "@/components/accounts/account-detail-fields";
import { FormError, SelectField, TextField } from "@/components/form/fields";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, useDialogForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { detailKeys, kindChoices, type AccountDetails } from "@/lib/account-details";
import { accountKinds } from "@/lib/accounts";
import { updateAccountSchema, type UpdateAccountInput } from "@/lib/schemas";
import { updateAccount } from "@/server/actions";

export type EditableAccount = { id: string; name: string; kind: keyof typeof accountKinds; details: AccountDetails | null };

/** A money account's name, type and bank, card or loan details. */
export function EditAccountDialog({ account, banks, open, onOpenChange }: { account: EditableAccount; banks: string[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Edit account</DialogTitle>
        <DialogDescription>Currency and balance stay as they are; use Reconcile to correct the balance.</DialogDescription>
        {/* Mounted with the dialog, so it opens with what is saved now. */}
        <EditForm account={account} banks={banks} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EditForm({ account, banks, onDone }: { account: EditableAccount; banks: string[]; onDone: () => void }) {
  const format = useFormat();
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UpdateAccountInput>({
    resolver: zodResolver(updateAccountSchema) as Resolver<UpdateAccountInput>,
    defaultValues: {
      id: account.id,
      name: account.name,
      kind: account.kind,
      details: Object.fromEntries(detailKeys.map((key) => [key, decimalDetails.includes(key) ? format.decimal(account.details?.[key] ?? "") : (account.details?.[key] ?? "")])),
    },
  });
  useDialogForm({ dirty: isDirty, busy: isSubmitting });
  const kind = useWatch({ control, name: "kind" });
  const choices = kindChoices(account.kind);

  async function onSubmit(values: UpdateAccountInput) {
    setServerError(undefined);
    const result = await updateAccount(values);
    if (!result.ok) return setServerError(result.error);
    toast.success("Account saved");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
      {choices.length > 1 && (
        <SelectField control={control} name="kind" label="Type" items={choices.map((k) => ({ value: k, label: accountKinds[k as keyof typeof accountKinds].label }))} />
      )}
      <TextField label="Name" autoComplete="off" error={errors.name?.message} {...register("name")} />
      <AccountDetailFields key={kind} banks={banks} control={control} register={register} setValue={setValue} errors={errors} kind={kind} />
      <FormError message={serverError} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="outline" onClick={onDone} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}
