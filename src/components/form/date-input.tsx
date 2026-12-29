"use client";

import { useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { toDate, toIso } from "@/lib/dates";

/** The kit's date picker in a plain form: the chosen day is posted as `name`, in ISO form. */
export function DateInput({
  name,
  label,
  placeholder,
  defaultValue = "",
}: {
  name: string;
  label: string;
  placeholder?: string;
  defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue);

  return (
    <div className="flex w-full flex-col gap-1.5">
      <span className="text-sm leading-none font-medium">{label}</span>
      <DatePicker label={label} placeholder={placeholder} value={toDate(value)} onChange={(date) => setValue(toIso(date))} className="w-full" />
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
