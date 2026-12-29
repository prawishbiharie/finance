"use client";

import { KeyRound, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { renderSVG } from "uqr";

import { FormError, TextField } from "@/components/form/fields";
import { useFormat } from "@/components/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { useToast } from "@/components/ui/toast";
import { authClient } from "@/lib/auth-client";
import { today } from "@/lib/dates";

/* ------------------------------ Two-factor ------------------------------ */

type Setup = { uri: string; backupCodes: string[] };

/** A code from a phone app on top of the password. */
export function TwoFactorCard({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<Setup>();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setPending(true);
    if (enabled) {
      const result = await authClient.twoFactor.disable({ password }).finally(() => setPending(false));
      if (result.error) return setError(result.error.message ?? "Could not turn it off");
      toast.success("Two-factor turned off");
      setPassword("");
      return router.refresh();
    }
    const { data, error } = await authClient.twoFactor.enable({ password }).finally(() => setPending(false));
    if (error || !data || !("totpURI" in data)) return setError(error?.message ?? "Could not turn it on");
    setSetup({ uri: data.totpURI, backupCodes: data.backupCodes });
    setPassword("");
  }

  // Only a working code turns it on, so a mistake in setup can't lock anyone out.
  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setPending(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, "") }).finally(() => setPending(false));
    if (error) return setError(error.message ?? "That code did not work");
    toast.success("Two-factor is on");
    setSetup(undefined);
    setCode("");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Two-factor sign-in {enabled && <Badge variant="success">On</Badge>}
        </CardTitle>
        <CardDescription>After your password, a 6-digit code from an authenticator app on your phone.</CardDescription>
      </CardHeader>
      <CardContent className="flex max-w-sm flex-col gap-4">
        {setup ? (
          <form onSubmit={confirm} noValidate className="flex flex-col gap-4">
            <p className="text-sm">Scan this with your authenticator app, then enter the code it shows.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made here, nothing to optimise */}
            <img
              src={`data:image/svg+xml,${encodeURIComponent(renderSVG(setup.uri))}`}
              alt="QR code for your authenticator app"
              className="size-48 rounded-md border border-border"
            />
            <p className="text-xs break-all text-muted-foreground">
              Can’t scan? Enter this key: {new URL(setup.uri).searchParams.get("secret")}
            </p>
            <div className="flex flex-col gap-2 rounded-md border border-border p-3">
              <p className="text-sm font-medium">Backup codes</p>
              <p className="text-xs text-muted-foreground">
                Save these now; they are not shown again. Each signs you in once if you lose your phone.
              </p>
              <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
                {setup.backupCodes.map((backup) => (
                  <li key={backup}>{backup}</li>
                ))}
              </ul>
            </div>
            <TextField
              name="code"
              label="Code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <FormError message={error} />
            <Button type="submit" disabled={pending || !code.trim()} className="self-start">
              {pending ? "Checking…" : "Turn on"}
            </Button>
          </form>
        ) : (
          <form onSubmit={start} noValidate className="flex flex-col gap-4">
            <Field className="w-full">
              <FieldLabel>Your password</FieldLabel>
              <PasswordInput autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
            <FormError message={error} />
            <Button type="submit" variant="outline" disabled={pending || !password} className="self-start">
              {enabled ? "Turn off two-factor" : "Set up two-factor"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------- Passkeys ------------------------------- */

export type PasskeyRow = { id: string; name: string | null; createdAt: Date | null };

/** Signing in with a fingerprint, face or security key instead of a password. */
export function PasskeysCard({ passkeys, timeZone }: { passkeys: PasskeyRow[]; timeZone: string }) {
  const format = useFormat();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await authClient.passkey.addPasskey({ name: name.trim() || undefined }).finally(() => setPending(false));
    if (result?.error) return toast.error("Could not add the passkey", result.error.message);
    toast.success("Passkey added");
    setName("");
    router.refresh();
  }

  async function remove(id: string) {
    const { error } = await authClient.passkey.deletePasskey({ id });
    if (error) return toast.error("Could not remove the passkey", error.message);
    toast.success("Passkey removed");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Passkeys</CardTitle>
        <CardDescription>Sign in with your fingerprint, face, screen lock or a security key.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {passkeys.map((passkey) => (
          <div key={passkey.id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
            <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{passkey.name || "Passkey"}</p>
              {passkey.createdAt && <p className="text-muted-foreground">Added {format.date(today(timeZone, passkey.createdAt))}</p>}
            </div>
            <Button variant="ghost" size="icon" aria-label={`Remove ${passkey.name || "passkey"}`} onClick={() => remove(passkey.id)}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <form onSubmit={add} className="flex max-w-sm flex-col gap-3">
          <TextField
            name="passkeyName"
            label="Name (optional)"
            placeholder="My laptop"
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={pending} className="self-start">
            Add a passkey
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
