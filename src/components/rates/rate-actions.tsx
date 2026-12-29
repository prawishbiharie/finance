"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useController, useForm, useWatch, type Resolver } from "react-hook-form";

import { FormError, TextField } from "@/components/form/fields";
import { CurrencyField, IsoDateField } from "@/components/form/money-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { rateSchema, type RateInput } from "@/lib/schemas";
import { deleteRate, followCurrency, releaseRate, setRate, unfollowCurrency, updateRates } from "@/server/actions";

function RateForm({
  base,
  currency,
  currencies,
  today,
  onSaved,
}: {
  base: string;
  currency?: string;
  currencies: string[];
  today: string;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RateInput>({
    resolver: zodResolver(rateSchema) as Resolver<RateInput>,
    defaultValues: { currency: currency ?? currencies[0] ?? "", rate: "", buyRate: "", date: today, perBase: false },
  });
  const { field: direction } = useController({ control, name: "perBase" });
  const perBase = Boolean(direction.value);
  const chosen = useWatch({ control, name: "currency" }) || "…";

  async function onSubmit(values: RateInput) {
    setServerError(undefined);
    const result = await setRate(values);
    if (!result.ok) return setServerError(result.error);
    toast.success(`Your rate for ${values.currency} is saved`);
    onSaved();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <CurrencyField control={control} name="currency" label="Currency" preferred={currencies} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="You get (selling)"
          inputMode="decimal"
          autoComplete="off"
          description={perBase ? `${chosen} for 1 ${base}. Used for totals.` : `${base} for 1 ${chosen}. Used for totals.`}
          error={errors.rate?.message}
          {...register("rate")}
        />
        <TextField
          label="You pay (buying)"
          inputMode="decimal"
          autoComplete="off"
          description="Optional, if it differs."
          error={errors.buyRate?.message}
          {...register("buyRate")}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={perBase} onCheckedChange={direction.onChange} />
        Type it the other way round: {chosen} for 1 {base}
      </label>
      <IsoDateField control={control} name="date" label="In force from" />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting} className="self-end">
        {isSubmitting ? "Saving…" : "Save rate"}
      </Button>
    </form>
  );
}

export function AddRateButton(props: { base: string; currency?: string; currencies: string[]; today: string }) {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <Plus className="size-4" aria-hidden="true" /> Set my rate
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-8">Set my rate</DialogTitle>
        <DialogDescription>It replaces the fetched rate until you change it or go back to automatic.</DialogDescription>
        <div className="mt-4">
          <RateForm {...props} onSaved={() => setOpen(false)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FollowForm({ onSaved }: { onSaved: () => void }) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const { control, handleSubmit, formState } = useForm<{ currency: string }>({ defaultValues: { currency: "" } });
  async function onSubmit({ currency }: { currency: string }) {
    setServerError(undefined);
    const result = await followCurrency(currency);
    if (!result.ok) return setServerError(result.error);
    toast.success(`Following ${currency}`);
    onSaved();
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <CurrencyField control={control} name="currency" label="Currency" />
      <FormError message={serverError} />
      <Button type="submit" disabled={formState.isSubmitting} className="self-end">
        {formState.isSubmitting ? "Adding…" : "Follow"}
      </Button>
    </form>
  );
}

export function FollowCurrencyButton() {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>Follow currency</DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-8">Follow a currency</DialogTitle>
        <DialogDescription>See its rate here without holding any of it.</DialogDescription>
        <div className="mt-4">
          <FollowForm onSaved={() => setOpen(false)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Fetches any missing rates right away. */
export function UpdateRatesButton() {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  if (!canEdit) return null;
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Update rates now"
      title="Update rates now"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await updateRates();
          if (!result.ok) return void toast.error(result.error);
          toast.success(result.data ? `${result.data} ${result.data === 1 ? "rate" : "rates"} added` : "Rates are up to date");
        })
      }
    >
      <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
    </Button>
  );
}

export function UseAutomaticButton({ currency }: { currency: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  if (!canEdit) return null;
  return (
    <Button
      variant="outline"
      onClick={async () => {
        const result = await releaseRate(currency);
        if (!result.ok) return void toast.error(result.error);
        toast.success(`${currency} follows the fetched rate again`);
      }}
    >
      Use automatic rate
    </Button>
  );
}

export function UnfollowButton({ currency }: { currency: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const router = useRouter();
  if (!canEdit) return null;
  return (
    <Button
      variant="outline"
      onClick={async () => {
        const result = await unfollowCurrency(currency);
        if (!result.ok) return void toast.error(result.error);
        router.push("/exchange-rates");
      }}
    >
      Stop following
    </Button>
  );
}

export function DeleteRateButton({ id, label }: { id: string; label: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  if (!canEdit) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Delete rate ${label}`}
      className="text-muted-foreground"
      onClick={async () => {
        const result = await deleteRate(id);
        if (!result.ok) toast.error(result.error);
      }}
    >
      <Trash2 className="size-4" />
    </Button>
  );
}
