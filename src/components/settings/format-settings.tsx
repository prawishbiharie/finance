"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { useFormat } from "@/components/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { dateFormats, numberFormats, weekStarts, type DateFormat, type FormatSettings, type NumberFormat, type WeekStart } from "@/lib/format";
import { updateFormats } from "@/server/format-actions";

const dates = Object.entries(dateFormats).map(([value, label]) => ({ value, label }));
const numbers = Object.entries(numberFormats).map(([value, { label }]) => ({ value, label }));
// An object lists number keys from low to high; a week is better offered with Monday first.
const days = ([1, 0, 6] as const).map((day) => ({ value: String(day), label: weekStarts[day] }));

/** How this person wants dates and amounts written. Kept with their account, so it goes for every device; saved as chosen. */
export function FormatSettingsCard() {
  const { settings } = useFormat();
  const [chosen, setChosen] = useState(settings);
  const router = useRouter();
  const toast = useToast();

  async function choose(change: Partial<FormatSettings>) {
    setChosen((now) => ({ ...now, ...change }));
    let saved = false;
    try {
      const result = await updateFormats(change);
      saved = result.ok;
      if (!result.ok) toast.error(result.error);
    } finally {
      // Also when no answer came, which the app itself reports.
      if (!saved) setChosen(settings);
    }
    if (saved) router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dates and amounts</CardTitle>
        <CardDescription>How they are written for you, on every device.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Choice label="Date format" items={dates} value={chosen.dateFormat} onChange={(value) => choose({ dateFormat: value as DateFormat })} />
        <Choice label="Number format" items={numbers} value={chosen.numberFormat} onChange={(value) => choose({ numberFormat: value as NumberFormat })} />
        <Choice label="First day of the week" items={days} value={String(chosen.weekStart)} onChange={(value) => choose({ weekStart: Number(value) as WeekStart })} />
      </CardContent>
    </Card>
  );
}

function Choice({ label, items, value, onChange }: { label: string; items: { value: string; label: string }[]; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <span id={id} className="text-sm font-medium">
        {label}
      </span>
      <Select items={items} value={value} onValueChange={(next) => next && onChange(next as string)}>
        <SelectTrigger aria-labelledby={id} className="w-40 min-w-0 shrink-0 tabular-nums">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} className="tabular-nums">
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
