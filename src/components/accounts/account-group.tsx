"use client";

import { ChevronDown } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/accordion";

/** A card of accounts that folds away: its name, change and total stay in sight. */
export function AccountGroup({
  title,
  change,
  total,
  children,
}: {
  title: string;
  change?: React.ReactNode;
  total?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <Collapsible defaultOpen>
        <div className="flex items-center gap-3 px-5 py-3.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="leading-6">
              <CollapsibleTrigger className="group gap-2 rounded-sm text-left text-base font-semibold">
                <ChevronDown
                  className="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-data-panel-open:rotate-0"
                  aria-hidden="true"
                />
                {title}
              </CollapsibleTrigger>
            </h2>
            {change}
          </div>
          {total && <div className="shrink-0 text-base font-semibold">{total}</div>}
        </div>
        <CollapsiblePanel>
          <div className="border-t border-border px-5 py-1">{children}</div>
        </CollapsiblePanel>
      </Collapsible>
    </Card>
  );
}
