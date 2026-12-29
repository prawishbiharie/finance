"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A button until it is wanted, then a search box while it is in use or holds a search. Escape empties and closes it. */
export function SearchBox({
  value,
  label,
  onChange,
  onClear,
  onSubmit,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
  onClear: () => void;
  onSubmit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const returnFocus = useRef(false);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(closing.current), []);

  if (!open && !value.trim()) {
    return (
      <Button
        ref={(button: HTMLButtonElement | null) => {
          if (button && returnFocus.current) button.focus();
          returnFocus.current = false;
        }}
        variant="outline"
        className="max-sm:px-2.5"
        onClick={() => setOpen(true)}
      >
        <Search className="size-4" />
        <span className="max-sm:sr-only">Search</span>
      </Button>
    );
  }

  return (
    <form
      role="search"
      className="relative w-full sm:w-40 xl:w-64"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}
    >
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        ref={input}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        aria-label={label}
        autoFocus={open}
        onFocus={() => {
          clearTimeout(closing.current);
          setOpen(true);
        }}
        // After the press that took the focus: closing moves the buttons beside the box out from under it.
        onBlur={() => {
          if (!value.trim()) closing.current = setTimeout(() => setOpen(false), 200);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          returnFocus.current = true;
          onClear();
          setOpen(false);
        }}
        className="h-9 bg-background pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onClear();
            input.current?.focus();
          }}
          className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      )}
    </form>
  );
}
