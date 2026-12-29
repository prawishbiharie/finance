"use client";

import { Accordion as BaseAccordion } from "@base-ui/react/accordion";
import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";

import { cn, type UIProps } from "@/lib/utils";
import { ChevronDownIcon } from "./icons";
import { focusRing } from "./styles";

const panel =
  "h-(--accordion-panel-height) overflow-hidden text-sm transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0";

export function Accordion({
  className,
  ...props
}: UIProps<typeof BaseAccordion.Root>) {
  return (
    <BaseAccordion.Root
      className={cn("w-full divide-y divide-border rounded-lg border border-border", className)}
      {...props}
    />
  );
}

export function AccordionItem({
  className,
  ...props
}: UIProps<typeof BaseAccordion.Item>) {
  return <BaseAccordion.Item className={cn(className)} {...props} />;
}

export function AccordionTrigger({
  className,
  children,
  ...props
}: UIProps<typeof BaseAccordion.Trigger>) {
  return (
    <BaseAccordion.Header className="flex">
      <BaseAccordion.Trigger
        className={cn(
          "group flex flex-1 items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-accent/50",
          focusRing,
          className,
        )}
        {...props}
      >
        {children}
        <ChevronDownIcon className="shrink-0 text-muted-foreground transition-transform duration-200 group-data-panel-open:rotate-180" />
      </BaseAccordion.Trigger>
    </BaseAccordion.Header>
  );
}

export function AccordionPanel({
  className,
  children,
  ...props
}: UIProps<typeof BaseAccordion.Panel>) {
  return (
    <BaseAccordion.Panel className={cn(panel)} {...props}>
      <div className={cn("px-4 pb-4 text-muted-foreground", className)}>{children}</div>
    </BaseAccordion.Panel>
  );
}

export function Collapsible({
  className,
  ...props
}: UIProps<typeof BaseCollapsible.Root>) {
  return <BaseCollapsible.Root className={cn(className)} {...props} />;
}

export function CollapsibleTrigger({
  className,
  ...props
}: UIProps<typeof BaseCollapsible.Trigger>) {
  return (
    <BaseCollapsible.Trigger
      className={cn("inline-flex items-center gap-2 text-sm font-medium", focusRing, className)}
      {...props}
    />
  );
}

export function CollapsiblePanel({
  className,
  ...props
}: UIProps<typeof BaseCollapsible.Panel>) {
  return (
    <BaseCollapsible.Panel
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden text-sm transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0",
        className,
      )}
      {...props}
    />
  );
}
