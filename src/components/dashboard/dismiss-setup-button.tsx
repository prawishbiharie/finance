"use client";

import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { setGettingStartedHidden } from "@/server/actions";

/** Hides the getting-started list; Settings → Display brings it back. */
export function DismissSetupButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      className="self-center text-muted-foreground"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setGettingStartedHidden(true);
        })
      }
    >
      Hide this widget
    </Button>
  );
}
