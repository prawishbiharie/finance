"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { setSignUpOpen } from "@/server/workspace-actions";

/** For whoever made the first account: whether the app takes new people without an invitation. */
export function SignUpCard({ open }: { open: boolean }) {
  const toast = useToast();
  const [checked, setChecked] = useState(open);
  const [pending, setPending] = useState(false);

  async function change(next: boolean) {
    setChecked(next);
    setPending(true);
    let saved = false;
    try {
      const result = await setSignUpOpen(next);
      saved = result.ok;
      if (result.ok) toast.success(next ? "Anyone can sign up" : "Sign-up is closed");
      else toast.error(result.error);
    } finally {
      if (!saved) setChecked(!next);
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>New accounts</CardTitle>
        <CardDescription>Who can create an account in this app. Only you can change this: yours was the first.</CardDescription>
      </CardHeader>
      <CardContent>
        <label className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">Anyone can sign up</span>
            <span className="text-sm text-muted-foreground">
              When off, it takes an invitation. People who already have an account can still sign in.
            </span>
          </span>
          <Switch checked={checked} disabled={pending} onCheckedChange={change} />
        </label>
      </CardContent>
    </Card>
  );
}
