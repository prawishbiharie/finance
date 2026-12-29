"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { BriefcaseBusiness, Copy, House } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { FormError, SelectField, TextField } from "@/components/form/fields";
import { CurrencyField } from "@/components/form/money-fields";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DialogFooter } from "@/components/ui/dialog";
import { goToWorkspace } from "@/components/workspace";
import { newWorkspaceSchema, type NewWorkspaceInput } from "@/lib/schemas";
import { timeZoneItems } from "@/lib/time-zones";
import { workspaceStartKeys, workspaceStarts, type WorkspaceLink } from "@/lib/workspaces";
import { addWorkspace, setupFinance } from "@/server/workspace-actions";

const starts = workspaceStartKeys.map((value) => ({ value, label: workspaceStarts[value].label, icon: { personal: House, business: BriefcaseBusiness, copy: Copy }[value] }));

/**
 * A new workspace: its name, what it starts with, base currency and time zone. `first` is the first
 * run, which asks only the last two; the name it gets can be changed in the settings.
 */
export function NewWorkspaceForm({
  name,
  baseCurrency = "EUR",
  first = false,
  workspaces = [],
  open,
  onCancel,
}: {
  name: string;
  baseCurrency?: string;
  first?: boolean;
  /** The ones it can be a copy of; `open` is suggested. */
  workspaces?: WorkspaceLink[];
  open?: string;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<NewWorkspaceInput>({
    resolver: zodResolver(newWorkspaceSchema) as Resolver<NewWorkspaceInput>,
    defaultValues: { name, baseCurrency, timeZone: "UTC", start: "personal", copyFrom: open },
  });
  const [zone, start = "personal", copyFrom, currency] = useWatch({ control, name: ["timeZone", "start", "copyFrom", "baseCurrency"] });
  const source = start === "copy" ? workspaces.find(({ id }) => id === copyFrom) : undefined;
  const timeZones = useMemo(() => timeZoneItems(zone), [zone]);

  // Only the browser knows the user's zone; read it after hydration so server and client match.
  useEffect(() => setValue("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone), [setValue]);

  async function onSubmit(values: NewWorkspaceInput) {
    setServerError(undefined);
    const result = await (first ? setupFinance(values) : addWorkspace(values));
    if (!result.ok) return setServerError(result.error);
    if (first) router.replace("/dashboard");
    else goToWorkspace(result.data);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {!first && (
        <>
          <TextField label="Name" autoComplete="off" error={errors.name?.message} {...register("name")} />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Start with</span>
            <ChoiceCards label="Start with" items={starts} value={start} onValueChange={(value) => setValue("start", value)} className="grid-cols-3" />
            <p className="text-xs text-muted-foreground">
              {source ? `The categories, payees, tags and rules of ${source.name}. No accounts, transactions or budgets.` : workspaceStarts[start].text}
            </p>
          </div>
          {start === "copy" && workspaces.length > 1 && (
            <SelectField control={control} name="copyFrom" label="Copy of" items={workspaces.map(({ id, name }) => ({ value: id, label: name }))} />
          )}
        </>
      )}
      <CurrencyField
        control={control}
        name="baseCurrency"
        label="Base currency"
        description={
          source && source.baseCurrency !== currency
            ? `${source.name} uses ${source.baseCurrency}, so its rules that look at an amount are left out.`
            : "Totals across currencies are converted into this one."
        }
        preferred={["EUR", "USD", "GBP"]}
      />
      <SelectField
        control={control}
        name="timeZone"
        label="Time zone"
        description="Decides what “today” and “this month” mean."
        items={timeZones}
      />
      <FormError message={serverError} />
      {onCancel ? (
        <DialogFooter className="mt-0">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Adding…" : "Add workspace"}
          </Button>
        </DialogFooter>
      ) : (
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? "Saving…" : "Get started"}
        </Button>
      )}
    </form>
  );
}
