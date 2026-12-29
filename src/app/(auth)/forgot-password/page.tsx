import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";

import { ForgotPasswordForm } from "@/components/auth/auth-forms";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { authRoutes } from "@/config/routes";
import { emailEnabled } from "@/lib/mailer";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Forgot your password?</h1>
      <Suspense fallback={<Skeleton className="h-40" />}>
        <ForgotPassword />
      </Suspense>
    </>
  );
}

/** The form, or why there is none: without email there is no way to send the link. */
async function ForgotPassword() {
  // How this installation is set up, not the one the app was built on.
  await io();
  // In development the link is in the server's log.
  if (!emailEnabled && process.env.NODE_ENV === "production") {
    return (
      <>
        <p className="mb-6 text-sm text-muted-foreground">
          Email is not set up for this app, so it can’t send you a reset link. Ask whoever runs it to set it up.
        </p>
        <Button className="w-full" render={<Link href={authRoutes.signIn} />}>
          Back to sign in
        </Button>
      </>
    );
  }
  return (
    <>
      <p className="mb-6 text-sm text-muted-foreground">Enter your email and we will send you a reset link.</p>
      <ForgotPasswordForm emailed={emailEnabled} />
    </>
  );
}
