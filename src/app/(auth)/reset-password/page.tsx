import { Suspense } from "react";

import { ResetPasswordForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Choose a new password</h1>
      <p className="mb-6 text-sm text-muted-foreground">You will be signed out everywhere else.</p>
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </>
  );
}
