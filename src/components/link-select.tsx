"use client";

import { useRouter } from "next/navigation";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type LinkOption = { value: string; label: string; href: string };

/** A choice in the page header, kept in the URL: each option is the page it leads to. */
export function LinkSelect({ label, value, options }: { label: string; value: string; options: LinkOption[] }) {
  const router = useRouter();
  return (
    <Select
      value={value}
      items={options}
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) router.push(option.href, { scroll: false });
      }}
    >
      <SelectTrigger aria-label={label} className="w-auto min-w-0 bg-background pointer-coarse:text-sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
