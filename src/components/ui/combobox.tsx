"use client";

import { Autocomplete as BaseAutocomplete } from "@base-ui/react/autocomplete";
import { Combobox as BaseCombobox } from "@base-ui/react/combobox";

import { cn, type UIProps } from "@/lib/utils";
import { CheckIcon, ChevronDownIcon, XIcon } from "./icons";
import { fieldBase, itemBase, popupBase, positionerBase } from "./styles";

const list = "max-h-72 overflow-y-auto p-1";
const empty = "px-3 py-2 text-sm text-muted-foreground empty:hidden";
const group = "px-2 py-1.5 text-xs font-medium text-muted-foreground";

/* ----------------------------- Combobox ----------------------------- */

export const Combobox = BaseCombobox.Root;
export const ComboboxValue = BaseCombobox.Value;
export const ComboboxGroup = BaseCombobox.Group;
export const ComboboxCollection = BaseCombobox.Collection;
export const ComboboxChips = BaseCombobox.Chips;
export const useComboboxFilter = BaseCombobox.useFilter;

export function ComboboxInput({
  className,
  wrapperClassName,
  clearable = true,
  ...props
}: UIProps<typeof BaseCombobox.Input> & {
  wrapperClassName?: string;
  /** Off where something always has to be chosen. */
  clearable?: boolean;
}) {
  return (
    <div className={cn("relative w-full min-w-56", wrapperClassName)}>
      <BaseCombobox.Input
        className={cn(fieldBase, "h-9", clearable ? "pr-16" : "pr-9", className)}
        // The current choice is replaced by what you type, instead of mixed with it.
        onClick={(event) => event.currentTarget.select()}
        // Enter on text that matches nothing would send the form, without what was typed.
        onKeyDown={(event) => {
          const input = event.currentTarget;
          const open = input.getAttribute("aria-expanded") === "true";
          if (event.key === "Enter" && open && !input.getAttribute("aria-activedescendant")) event.preventDefault();
        }}
        {...props}
      />
      <div className="absolute inset-y-0 right-1 flex items-center">
        {clearable && (
          <BaseCombobox.Clear
            aria-label="Clear"
            className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          >
            <XIcon />
          </BaseCombobox.Clear>
        )}
        <BaseCombobox.Trigger
          aria-label="Open"
          className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <ChevronDownIcon />
        </BaseCombobox.Trigger>
      </div>
    </div>
  );
}

export function ComboboxContent({
  className,
  children,
  sideOffset = 6,
  ...props
}: UIProps<typeof BaseCombobox.Popup> & { sideOffset?: number }) {
  return (
    <BaseCombobox.Portal>
      <BaseCombobox.Positioner sideOffset={sideOffset} className={positionerBase}>
        <BaseCombobox.Popup
          className={cn(popupBase, "w-(--anchor-width) min-w-48", className)}
          {...props}
        >
          {children}
        </BaseCombobox.Popup>
      </BaseCombobox.Positioner>
    </BaseCombobox.Portal>
  );
}

export function ComboboxEmpty({
  className,
  ...props
}: UIProps<typeof BaseCombobox.Empty>) {
  return <BaseCombobox.Empty className={cn(empty, className)} {...props} />;
}

export function ComboboxList({
  className,
  ...props
}: UIProps<typeof BaseCombobox.List>) {
  return <BaseCombobox.List className={cn(list, className)} {...props} />;
}

export function ComboboxItem({
  className,
  children,
  ...props
}: UIProps<typeof BaseCombobox.Item>) {
  return (
    <BaseCombobox.Item className={cn(itemBase, "pr-8", className)} {...props}>
      {children}
      <BaseCombobox.ItemIndicator className="absolute right-2 flex text-xs">
        <CheckIcon />
      </BaseCombobox.ItemIndicator>
    </BaseCombobox.Item>
  );
}

export function ComboboxGroupLabel({
  className,
  ...props
}: UIProps<typeof BaseCombobox.GroupLabel>) {
  return <BaseCombobox.GroupLabel className={cn(group, className)} {...props} />;
}

export function ComboboxChip({
  className,
  children,
  ...props
}: UIProps<typeof BaseCombobox.Chip>) {
  return (
    <BaseCombobox.Chip
      className={cn(
        "flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs",
        className,
      )}
      {...props}
    >
      {children}
      <BaseCombobox.ChipRemove aria-label="Remove" className="text-muted-foreground hover:text-foreground">
        <XIcon />
      </BaseCombobox.ChipRemove>
    </BaseCombobox.Chip>
  );
}

/* ---------------------------- Autocomplete ---------------------------- */

export const Autocomplete = BaseAutocomplete.Root;

export function AutocompleteInput({
  className,
  ...props
}: UIProps<typeof BaseAutocomplete.Input>) {
  return (
    <BaseAutocomplete.Input
      className={cn(fieldBase, "h-9 min-w-56", className)}
      {...props}
    />
  );
}

/** The arrow inside the input's right edge that opens the whole list. */
export function AutocompleteTrigger({ className, ...props }: UIProps<typeof BaseAutocomplete.Trigger>) {
  return (
    <BaseAutocomplete.Trigger
      className={cn("absolute inset-y-0 right-1 my-auto flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground", className)}
      {...props}
    >
      <ChevronDownIcon />
    </BaseAutocomplete.Trigger>
  );
}

export function AutocompleteContent({
  className,
  children,
  sideOffset = 6,
  ...props
}: UIProps<typeof BaseAutocomplete.Popup> & { sideOffset?: number }) {
  return (
    <BaseAutocomplete.Portal>
      <BaseAutocomplete.Positioner sideOffset={sideOffset} className={positionerBase}>
        <BaseAutocomplete.Popup
          className={cn(popupBase, "w-(--anchor-width) min-w-48", className)}
          {...props}
        >
          {children}
        </BaseAutocomplete.Popup>
      </BaseAutocomplete.Positioner>
    </BaseAutocomplete.Portal>
  );
}

export function AutocompleteEmpty({
  className,
  ...props
}: UIProps<typeof BaseAutocomplete.Empty>) {
  return <BaseAutocomplete.Empty className={cn(empty, className)} {...props} />;
}

export function AutocompleteList({
  className,
  ...props
}: UIProps<typeof BaseAutocomplete.List>) {
  return <BaseAutocomplete.List className={cn(list, className)} {...props} />;
}

export function AutocompleteItem({
  className,
  ...props
}: UIProps<typeof BaseAutocomplete.Item>) {
  return <BaseAutocomplete.Item className={cn(itemBase, className)} {...props} />;
}
