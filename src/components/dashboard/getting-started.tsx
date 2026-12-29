import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";

import { DismissSetupButton } from "@/components/dashboard/dismiss-setup-button";
import { AddTransactionTrigger } from "@/components/transactions/add-transaction-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { setupSteps, SetupStepKey } from "@/lib/getting-started";
import { cn } from "@/lib/utils";

const row =
  "group flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

/** First steps as a checklist, with a bar of one segment per step. */
export function GettingStarted({ steps, done, name }: { steps: typeof setupSteps; done: Record<SetupStepKey, boolean>; name: string }) {
  const finished = steps.filter((step) => done[step.key]).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Getting started</CardTitle>
        <CardDescription>{name}, let’s finish setting up this workspace</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div
          role="progressbar"
          aria-label="Getting started progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={finished}
          aria-valuetext={`${finished} of ${steps.length} steps done`}
          className="flex items-center gap-1"
        >
          {steps.map((step, index) => (
            <span key={step.key} className={cn("h-2 flex-1 rounded-full", index < finished ? "bg-success" : "bg-muted")} />
          ))}
        </div>
        <ol className="flex flex-col divide-y divide-border">
          {steps.map((step) => {
            const complete = done[step.key];
            const content = (
              <>
                <span aria-hidden="true" className="w-6 shrink-0 text-center text-base">
                  {step.icon}
                </span>
                <span className={cn("min-w-0 flex-1 text-sm font-medium", complete && "text-muted-foreground line-through")}>
                  {step.title}
                  <span className="sr-only">{complete ? " (done)" : ""}</span>
                </span>
                {complete ? (
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-background" aria-hidden="true">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                ) : (
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                )}
              </>
            );
            return (
              <li key={step.key}>
                {"href" in step ? (
                  <Link href={step.href} className={row}>
                    {content}
                  </Link>
                ) : (
                  <AddTransactionTrigger className={row}>{content}</AddTransactionTrigger>
                )}
              </li>
            );
          })}
        </ol>
        <DismissSetupButton />
      </CardContent>
    </Card>
  );
}
