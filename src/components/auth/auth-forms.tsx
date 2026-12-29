"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { FormError, PasswordField, TextField } from "@/components/form/fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { authRoutes, invitePath } from "@/config/routes";
import { authClient } from "@/lib/auth-client";

/* ------------------------------ Shared ------------------------------ */

const email = z.email("Enter a valid email");
/** Keep in sync with `minPasswordLength` in `src/lib/auth.ts`. */
const newPassword = z.string().min(8, "Password must be at least 8 characters");

const linkClass = "font-medium text-foreground underline-offset-4 hover:underline";

/**
 * Only same-site relative paths are allowed as redirect targets. Rejects `//host` and
 * `/\host`, which browsers treat as protocol-relative URLs to another site.
 */
function safeNext(value: string | null) {
  return value && /^\/(?![/\\])/.test(value) ? value : authRoutes.afterSignIn;
}

/** Replaces a form once it has done its job ("check your email" and similar). */
function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-muted-foreground">{children}</p>
      <Link href={authRoutes.signIn} className={linkClass}>
        Back to sign in
      </Link>
    </div>
  );
}

/* ------------------------------ Sign in ----------------------------- */

const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});
type SignInValues = z.infer<typeof signInSchema>;

/** Uses `useSearchParams`, so render it inside <Suspense>. `signUp` is the way to an account, for those who may make one. */
export function SignInForm({ signUp }: { signUp?: React.ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [serverError, setServerError] = useState<string>();
  const [secondStep, setSecondStep] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema) });

  async function onSubmit(values: SignInValues) {
    setServerError(undefined);
    const { data, error } = await authClient.signIn.email(values);
    if (error) return setServerError(error.message ?? "Could not sign in");
    // With two-factor on, the password alone does not sign in yet.
    if (data && "twoFactorRedirect" in data) return setSecondStep(true);
    signedIn();
  }

  function signedIn() {
    router.push(next);
    router.refresh();
  }

  async function withPasskey() {
    setServerError(undefined);
    const result = await authClient.signIn.passkey();
    if (result?.error) return setServerError(result.error.message ?? "Could not sign in with a passkey");
    signedIn();
  }

  if (secondStep) return <TwoFactorStep onDone={signedIn} />;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {params.get("reset") === "1" && <Alert>Password updated. Sign in with your new password.</Alert>}
      <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      <PasswordField
        label="Password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register("password")}
      />
      <Link
        href={authRoutes.forgotPassword}
        className="-mt-2 self-end text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        Forgot password?
      </Link>
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
      <Button type="button" variant="outline" onClick={withPasskey}>
        <KeyRound className="size-4" /> Sign in with a passkey
      </Button>
      {signUp}
    </form>
  );
}

/** The code from an authenticator app, or one of the backup codes. */
function TwoFactorStep({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [trust, setTrust] = useState(false);
  const [serverError, setServerError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setServerError(undefined);
    setPending(true);
    const body = { code: backup ? code.trim() : code.replace(/\s/g, ""), trustDevice: trust };
    const { error } = await (backup ? authClient.twoFactor.verifyBackupCode(body) : authClient.twoFactor.verifyTotp(body)).finally(() => setPending(false));
    if (error) return setServerError(error.message ?? "That code did not work");
    onDone();
  }

  return (
    <form onSubmit={verify} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {backup ? "Enter one of your backup codes. Each works once." : "Enter the 6-digit code from your authenticator app."}
      </p>
      <TextField
        key={backup ? "backup" : "totp"}
        name="code"
        label={backup ? "Backup code" : "Code"}
        inputMode={backup ? "text" : "numeric"}
        autoComplete="one-time-code"
        autoFocus
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={trust} onCheckedChange={setTrust} /> Don’t ask again on this device for 30 days
      </label>
      <FormError message={serverError} />
      <Button type="submit" disabled={pending || !code.trim()}>
        {pending ? "Checking…" : "Verify"}
      </Button>
      <button
        type="button"
        className={`text-sm ${linkClass}`}
        onClick={() => {
          setBackup(!backup);
          setCode("");
          setServerError(undefined);
        }}
      >
        {backup ? "Use the authenticator app" : "Use a backup code"}
      </button>
    </form>
  );
}

/* ------------------------------ Sign up ----------------------------- */

const signUpSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  email,
  password: newPassword,
});
type SignUpValues = z.infer<typeof signUpSchema>;

/** `invite` is the token of the invitation they came with; it leads there, and opens a closed sign-up. */
export function SignUpForm({ invite }: { invite?: string }) {
  const next = invite ? invitePath(invite) : authRoutes.afterSignIn;
  const router = useRouter();
  const [serverError, setServerError] = useState<string>();
  const [checkEmail, setCheckEmail] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({ resolver: zodResolver(signUpSchema) });

  async function onSubmit(values: SignUpValues) {
    setServerError(undefined);
    const { data, error } = await authClient.signUp.email({ ...values, callbackURL: next });
    if (error) return setServerError(error.message ?? "Could not create account");
    // No session yet means the app requires a verified email before sign-in.
    if (!data?.token) return setCheckEmail(values.email);
    router.push(next);
    router.refresh();
  }

  if (checkEmail) {
    return (
      <Notice title="Check your email">
        We sent a verification link to <span className="font-medium text-foreground">{checkEmail}</span>. Open it to
        finish creating your account.
      </Notice>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <TextField label="Name" autoComplete="name" error={errors.name?.message} {...register("name")} />
      <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      <PasswordField
        label="Password"
        autoComplete="new-password"
        description="At least 8 characters."
        error={errors.password?.message}
        {...register("password")}
      />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href={invite ? `${authRoutes.signIn}?next=${encodeURIComponent(next)}` : authRoutes.signIn} className={linkClass}>
          Sign in
        </Link>
      </p>
    </form>
  );
}

/* -------------------------- Forgot password ------------------------- */

const forgotSchema = z.object({ email });
type ForgotValues = z.infer<typeof forgotSchema>;

/** Without `emailed` the link is only in the server's log, as in development without email. */
export function ForgotPasswordForm({ emailed }: { emailed: boolean }) {
  const [sentTo, setSentTo] = useState<string>();
  const [serverError, setServerError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema) });

  async function onSubmit(values: ForgotValues) {
    setServerError(undefined);
    const { error } = await authClient.requestPasswordReset({
      email: values.email,
      redirectTo: authRoutes.resetPassword,
    });
    if (error) return setServerError(error.message ?? "Could not send the email");
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <Notice title={emailed ? "Check your email" : "Check the server’s log"}>
        If an account exists for <span className="font-medium text-foreground">{sentTo}</span>, a reset link is{" "}
        {emailed ? "on its way" : "in the server’s log. Email is not set up yet"}.
      </Notice>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Sending…" : "Send reset link"}
      </Button>
      <Link href={authRoutes.signIn} className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </form>
  );
}

/* -------------------------- Reset password -------------------------- */

const resetSchema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((values) => values.password === values.confirm, {
    path: ["confirm"],
    message: "Passwords do not match",
  });
type ResetValues = z.infer<typeof resetSchema>;

/** Reads `?token=` from the emailed link, so render it inside <Suspense>. */
export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [serverError, setServerError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({ resolver: zodResolver(resetSchema) });

  if (!token || params.get("error")) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        <h2 className="text-base font-semibold">Link expired or invalid</h2>
        <p className="text-muted-foreground">Request a new password reset link to continue.</p>
        <Link href={authRoutes.forgotPassword} className={linkClass}>
          Request a new link
        </Link>
      </div>
    );
  }

  async function onSubmit(values: ResetValues) {
    setServerError(undefined);
    const { error } = await authClient.resetPassword({ newPassword: values.password, token: token! });
    if (error) return setServerError(error.message ?? "Could not reset password");
    router.push(`${authRoutes.signIn}?reset=1`);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <PasswordField
        label="New password"
        autoComplete="new-password"
        description="At least 8 characters."
        error={errors.password?.message}
        {...register("password")}
      />
      <PasswordField
        label="Confirm password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...register("confirm")}
      />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Saving…" : "Reset password"}
      </Button>
    </form>
  );
}
