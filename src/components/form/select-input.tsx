"use client";

import { useId, useState } from "react";

import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Item = { value: string; label: string };

/** A select for a plain form: what is picked is sent as `name`. Starts on the first item. */
export function SelectInput({ name, label, items, groups = [] }: { name: string; label: string; items: Item[]; groups?: { label: string; items: Item[] }[] }) {
  const id = useId();
  const [value, setValue] = useState(items[0].value);
  const option = (item: Item) => (
    <SelectItem key={item.value} value={item.value}>
      {item.label}
    </SelectItem>
  );

  return (
    <div className="flex w-full flex-col gap-1.5">
      <span id={id} className="text-sm leading-none font-medium">
        {label}
      </span>
      <Select items={[...items, ...groups.flatMap((group) => group.items)]} value={value} onValueChange={(next) => setValue(next ?? "")}>
        <SelectTrigger aria-labelledby={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map(option)}
          {groups
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <SelectGroup key={group.label}>
                <SelectGroupLabel>{group.label}</SelectGroupLabel>
                {group.items.map(option)}
              </SelectGroup>
            ))}
        </SelectContent>
      </Select>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
