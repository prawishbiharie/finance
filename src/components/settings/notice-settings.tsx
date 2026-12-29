"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { FormError, SelectField } from "@/components/form/fields";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { noticeKindKeys, noticeKinds, type NoticeKind } from "@/lib/notices";
import { useToast } from "@/components/ui/toast";
import { updateNoticeSettings } from "@/server/actions";

const spans = [1, 3, 7, 14, 30].map((days) => ({
  value: String(days),
  label: days === 1 ? "1 day ahead" : `${days} days ahead`,
}));

type Values = { noticeDays: string; noticeIncome: boolean; noticeOff: NoticeKind[] };

/** Which notifications to show, how far ahead they look and whether money coming in counts. */
export function NoticeSettingsForm({ defaults }: { defaults: { noticeDays: number; noticeIncome: boolean; noticeOff: NoticeKind[] } }) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const initial: Values = { noticeDays: String(defaults.noticeDays), noticeIncome: defaults.noticeIncome, noticeOff: defaults.noticeOff };
  const items = spans.some((s) => s.value === initial.noticeDays)
    ? spans
    : [...spans, { value: initial.noticeDays, label: `${initial.noticeDays} days ahead` }];
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting, isDirty },
  } = useForm<Values>({ defaultValues: initial });

  async function onSubmit(values: Values) {
    setServerError(undefined);
    const result = await updateNoticeSettings({ noticeDays: Number(values.noticeDays), noticeIncome: values.noticeIncome, noticeOff: values.noticeOff });
    if (!result.ok) return setServerError(result.error);
    toast.success("Notifications saved");
    reset(values);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <Controller
        control={control}
        name="noticeOff"
        render={({ field }) => (
          <div role="group" aria-label="Notify me about" className="flex flex-col divide-y divide-border border-b border-border">
            {noticeKindKeys.map((kind) => (
              <label key={kind} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{noticeKinds[kind].label}</span>
                  <span className="text-sm text-muted-foreground">{noticeKinds[kind].description}</span>
                </span>
                <Switch
                  checked={!field.value.includes(kind)}
                  onCheckedChange={(on) => field.onChange(on ? field.value.filter((k) => k !== kind) : [...field.value, kind])}
                />
              </label>
            ))}
          </div>
        )}
      />
      <SelectField
        control={control}
        name="noticeDays"
        label="Look ahead"
        description="For bills and payments. Overdue ones always show."
        items={items}
        className="max-w-xs"
      />
      <Controller
        control={control}
        name="noticeIncome"
        render={({ field }) => (
          <label className="flex items-center justify-between gap-4 border-t border-border pt-5">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Money coming in</span>
              <span className="text-sm text-muted-foreground">Expected income and invoices you are waiting on.</span>
            </span>
            <Switch ref={field.ref} checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
          </label>
        )}
      />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting || !isDirty} className="self-start">
        {isSubmitting ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
