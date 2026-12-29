"use client";

import { Pencil, Plus } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";

import { FormError, SelectField, TextareaField, TextField } from "@/components/form/fields";
import { SuggestField } from "@/components/form/suggest-field";
import { PayeePictureField } from "@/components/settings/payee-picture-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, useDialogForm } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { payeeKinds } from "@/lib/payees";
import { payeeDetailsSchema, type PayeeDetailsInput } from "@/lib/schemas";
import { addPayee, savePayee } from "@/server/actions";

type Option = { id: string; name: string; icon?: string | null };
type Props = {
  initial: Required<PayeeDetailsInput>;
  accounts: { money: Option[]; expense: Option[]; income: Option[] };
  banks: string[];
};

/** "Edit details" for one payee: what it is, what it fills in and how to reach it. */
export function PayeeDetailsDialog(props: Props) {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Pencil className="size-4" /> Edit details
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle>{props.initial.name}</DialogTitle>
          <DialogDescription>A new transaction takes the default category and account, or else those of the last one.</DialogDescription>
          {/* Mounted with the dialog, so it opens with what is saved now. */}
          <DetailsForm {...props} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

const blank = { name: "", kind: "", categoryId: "", accountId: "", contact: "", website: "", bank: "", accountNumber: "", aliases: "", notes: "", picture: "" } as const;

/** "Add payee": a name, and any of the same details. */
export function AddPayeeButton(props: Omit<Props, "initial">) {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" /> Add payee
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Add payee</DialogTitle>
          <DialogDescription>A shop, person or company you pay or get paid by. Only the name is needed.</DialogDescription>
          <DetailsForm adding initial={blank} {...props} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

const withIcon = ({ id, name, icon }: Option) => ({ value: id, label: icon ? `${icon} ${name}` : name });

function DetailsForm({ initial, accounts, banks, adding = false, onDone }: Props & { adding?: boolean; onDone: () => void }) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<PayeeDetailsInput>({
    resolver: zodResolver(payeeDetailsSchema) as Resolver<PayeeDetailsInput>,
    defaultValues: initial,
  });
  useDialogForm({ dirty: isDirty, busy: isSubmitting });
  const [name, website] = useWatch({ control, name: ["name", "website"] });

  async function onSubmit(values: PayeeDetailsInput) {
    setServerError(undefined);
    const result = await (adding ? addPayee : savePayee)(values);
    if (!result.ok) return setServerError(result.error);
    toast.success(adding ? `${values.name.trim()} added` : "Payee saved");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
      {adding && <TextField label="Name" autoComplete="off" autoFocus maxLength={120} error={errors.name?.message} {...register("name")} />}
      <Controller
        control={control}
        name="picture"
        render={({ field }) => <PayeePictureField name={name} website={website ?? ""} value={field.value ?? ""} onChange={field.onChange} />}
      />
      <SelectField
        control={control}
        name="categoryId"
        label="Default category"
        placeholder="None"
        items={[{ value: "", label: "None" }, ...accounts.expense.map(withIcon), ...accounts.income.map(withIcon)]}
      />
      <SelectField
        control={control}
        name="accountId"
        label="Default account"
        placeholder="None"
        items={[{ value: "", label: "None" }, ...accounts.money.map(({ id, name }) => ({ value: id, label: name }))]}
      />
      <SelectField
        control={control}
        name="kind"
        label="Type"
        placeholder="Not set"
        items={[{ value: "", label: "Not set" }, ...Object.entries(payeeKinds).map(([value, label]) => ({ value, label }))]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Phone or email" autoComplete="off" autoCapitalize="none" error={errors.contact?.message} {...register("contact")} />
        <TextField label="Website" autoComplete="off" autoCapitalize="none" spellCheck={false} error={errors.website?.message} {...register("website")} />
        <SuggestField control={control} name="bank" label="Bank" options={banks} />
        <TextField label="Account number" autoComplete="off" error={errors.accountNumber?.message} {...register("accountNumber")} />
      </div>
      <TextareaField
        label="Other names"
        rows={2}
        description="How the bank writes it, one on a line. Bank files and search find the payee by these too."
        error={errors.aliases?.message}
        {...register("aliases")}
      />
      <TextareaField label="Notes" rows={3} error={errors.notes?.message} {...register("notes")} />
      <FormError message={serverError} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="outline" onClick={onDone} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : adding ? "Add payee" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}
