"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { TextField } from "@/components/form/fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { goToWorkspace } from "@/components/workspace";
import { deleteWorkspace } from "@/server/workspace-actions";

export function DeleteWorkspaceCard({ name }: { name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [typed, setTyped] = useState("");

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle>Delete workspace</CardTitle>
        <CardDescription>
          Permanently removes this workspace and everything in it, for everyone. This can’t be undone, so{" "}
          <Link href="/settings/data" className="font-medium text-foreground underline underline-offset-4">
            download a backup
          </Link>{" "}
          first if you want to keep it.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex max-w-sm flex-col gap-4">
        <TextField name="confirm" label={`Type “${name}” to confirm`} autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <ConfirmDialog
          trigger={
            <Button variant="destructive" disabled={typed.trim() !== name} className="self-start">
              Delete workspace
            </Button>
          }
          title={`Delete ${name}?`}
          description="Its accounts, transactions, receipts and audit log are removed immediately. This can’t be undone."
          confirmLabel="Delete workspace"
          destructive
          onConfirm={async () => {
            const result = await deleteWorkspace(typed);
            if (!result.ok) {
              toast.error(result.error);
              return false;
            }
            if (result.data) goToWorkspace(result.data);
            else router.replace("/setup");
          }}
        />
      </CardContent>
    </Card>
  );
}
