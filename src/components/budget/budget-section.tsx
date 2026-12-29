"use client";

import { ChevronDown } from "lucide-react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/accordion";
import { Card } from "@/components/ui/card";

/** Income or expenses: a band with the section's name and column headings, over rows that fold away. */
export function BudgetSection({ title, actualLabel, children }: { title: string; actualLabel: string; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <Collapsible defaultOpen>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-4 bg-muted/60 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem] sm:px-5">
          <h2>
            <CollapsibleTrigger className="group gap-2 rounded-sm text-left font-semibold">
              <ChevronDown
                className="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-data-panel-open:rotate-0"
                aria-hidden="true"
              />
              {title}
            </CollapsibleTrigger>
          </h2>
          <span aria-hidden="true" className="text-right text-sm font-medium text-muted-foreground">
            Planned
          </span>
          <span aria-hidden="true" className="hidden text-right text-sm font-medium text-muted-foreground sm:block">
            {actualLabel}
          </span>
          <span aria-hidden="true" className="hidden text-right text-sm font-medium text-muted-foreground sm:block">
            Remaining
          </span>
        </div>
        <CollapsiblePanel>
          <div className="px-4 pb-3 sm:px-5">{children}</div>
        </CollapsiblePanel>
      </Collapsible>
    </Card>
  );
}
