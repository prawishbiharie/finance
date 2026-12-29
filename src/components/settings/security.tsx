"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { FormError, PasswordField } from "@/components/form/fields";
import { useFormat } from "@/components/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { useToast } from "@/components/ui/toast";
import { authRoutes } from "@/config/routes";
import { authClient } from "@/lib/auth-client";
import { today } from "@/lib/dates";
import { describeAgent } from "@/lib/user-agent";

/* -------------------------- Email verification -------------------------- */

export function VerifyEmailNotice({ email }: { email: string }) {
  const toast = useToast();
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/settings" }).finally(() => setSending(false));
    if (error) toast.error("Could not send email", error.message);
    else toast.success("Verification email sent", "Check your inbox.");
  }

  return (
    <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-3">
      <span>Your email address ({email}) is not verified.</span>
      <Button size="sm" variant="outline" disabled={sending} onClick={resend}>
        {sending ? "Sending…" : "Resend email"}
      </Button>
    </Alert>
  );
}

/* ---------------------------- Change password ---------------------------- */

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z.string().min(8, "Password must be at least 8 characters"),
    confirm: z.string(),
  })
  .refine((values) => values.next === values.confirm, { path: ["confirm"], message: "Passwords do not match" });
type PasswordValues = z.infer<typeof passwordSchema>;

export function ChangePasswordCard({ email, verified }: { email: string; verified: boolean }) {
  const toast = useToast();
  const [serverError, setServerError] = useState<string>();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema) });

  async function onSubmit(values: PasswordValues) {
    setServerError(undefined);
    const { error } = await authClient.changePassword({
      currentPassword: values.current,
      newPassword: values.next,
      revokeOtherSessions: true,
    });
    if (error) return setServerError(error.message ?? "Could not change password");
    toast.success("Password changed", "Other devices were signed out.");
    reset();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email and password</CardTitle>
        <CardDescription>Changing the password signs you out on every other device.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4 text-sm">
          <span className="font-medium">Email</span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{email}</span>
          {verified && <Badge variant="secondary">Verified</Badge>}
        </div>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex max-w-sm flex-col gap-4">
          <PasswordField
            label="Current password"
            autoComplete="current-password"
            error={errors.current?.message}
            {...register("current")}
          />
          <PasswordField
            label="New password"
            autoComplete="new-password"
            error={errors.next?.message}
            {...register("next")}
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            error={errors.confirm?.message}
            {...register("confirm")}
          />
          <FormError message={serverError} />
          <Button type="submit" disabled={isSubmitting} className="self-start">
            {isSubmitting ? "Saving…" : "Change password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/* ----------------------------- Active sessions ---------------------------- */

export type SessionRow = {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: Date;
};

/** An address as people write it: IPv6 is stored in full, with the part of the device itself as zeros. */
function shortAddress(address?: string | null) {
  if (!address) return "Unknown address";
  if (!address.includes(":") || !URL.canParse(`http://[${address}]`)) return address;
  const short = new URL(`http://[${address}]`).hostname.slice(1, -1);
  return short === "::" ? "Local address" : short;
}

/** Sessions are loaded by the page on the server; changes refresh the route. */
export function SessionsCard({
  sessions,
  currentToken,
  timeZone,
}: {
  sessions: SessionRow[] | null;
  currentToken: string;
  timeZone: string;
}) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();

  async function revoke(token: string) {
    const { error } = await authClient.revokeSession({ token });
    if (error) return toast.error("Could not sign out that device", error.message);
    toast.success("Device signed out");
    router.refresh();
  }

  async function revokeOthers() {
    const { error } = await authClient.revokeOtherSessions();
    if (error) return toast.error("Could not sign out other devices", error.message);
    toast.success("Signed out of all other devices");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>Devices currently signed in to your account.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!sessions && (
          <p className="text-sm text-muted-foreground">
            To see your devices, sign out and in again: the list is only shown within a day of signing in.
          </p>
        )}
        {sessions?.map((session) => {
          const isCurrent = session.token === currentToken;
          return (
            <div
              key={session.id}
              className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
            >
              <div className="min-w-0 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  {describeAgent(session.userAgent)}
                  {isCurrent && <Badge variant="success">This device</Badge>}
                </p>
                <p className="truncate text-muted-foreground">
                  {shortAddress(session.ipAddress)} · signed in {format.date(today(timeZone, session.createdAt))}
                </p>
              </div>
              {!isCurrent && (
                <Button size="sm" variant="outline" onClick={() => revoke(session.token)}>
                  Sign out
                </Button>
              )}
            </div>
          );
        })}
        {sessions?.some((session) => session.token !== currentToken) && (
          <Button variant="outline" className="self-start" onClick={revokeOthers}>
            Sign out other devices
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/* ----------------------------- Delete account ----------------------------- */

/** `workspaces` are the names of their own, which go with the account; `shared` those of them with others in it. */
export function DeleteAccountCard({ workspaces, shared }: { workspaces: string[]; shared: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [password, setPassword] = useState("");

  async function deleteAccount() {
    const { error } = await authClient.deleteUser({ password });
    if (error) {
      toast.error("Could not delete account", error.message);
      return false; // keep the dialog open
    }
    router.push(authRoutes.afterSignOut);
    router.refresh();
  }

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle>Delete account</CardTitle>
        <CardDescription>
          {workspaces.length > 0 ? (
            <>
              Permanently removes your account and everything in {new Intl.ListFormat("en").format(workspaces)}: accounts,
              transactions and receipts. Anyone you invited loses access. This can’t be undone, so{" "}
              <Link href="/settings/data" className="font-medium text-foreground underline underline-offset-4">
                download a backup
              </Link>{" "}
              first if you want to keep it.
            </>
          ) : (
            "Permanently removes your account. Workspaces you were invited to stay with their owners. This can’t be undone."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex max-w-sm flex-col gap-4">
        {shared.length > 0 && (
          <Alert variant="warning">
            Others use {new Intl.ListFormat("en").format(shared)}. To let them keep it, open it and make one of them the owner first, under{" "}
            <Link href="/settings/sharing" className="font-medium underline underline-offset-4">
              Members
            </Link>
            .
          </Alert>
        )}
        <Field className="w-full">
          <FieldLabel>Confirm with your password</FieldLabel>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <ConfirmDialog
          trigger={
            <Button variant="destructive" disabled={!password} className="self-start">
              Delete my account
            </Button>
          }
          title="Delete your account?"
          description={
            workspaces.length > 0
              ? `Your accounts, transactions and receipts are removed immediately${shared.length > 0 ? ", also for the others who use them" : ""}. This can’t be undone.`
              : "You are signed out and lose access immediately. This can’t be undone."
          }
          confirmLabel="Delete account"
          destructive
          onConfirm={deleteAccount}
        />
      </CardContent>
    </Card>
  );
}
