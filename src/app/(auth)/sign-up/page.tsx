import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";

import { SignUpForm } from "@/components/auth/auth-forms";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { authRoutes } from "@/config/routes";
import { openInvite } from "@/server/workspaces";
import { signUpOpen } from "@/server/sign-up";

export const metadata = { title: "Sign up" };

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <>
      <RedirectIfSignedIn />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <SignUp searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** The form, for anyone while sign-up is open and otherwise for whoever comes with an invitation. */
async function SignUp({ searchParams }: Pick<PageProps<"/sign-up">, "searchParams">) {
  const { invite: token } = await searchParams;
  await io();
  const invite = typeof token === "string" ? await openInvite(token) : undefined;
  if (!invite && !(await signUpOpen())) {
    return (
      <>
        <h1 className="mb-1 text-xl font-semibold">Sign-up is closed</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          {token
            ? "This invitation has expired or was withdrawn. Ask for a new one to create an account."
            : "You need an invitation to create an account. If you have one, open the link in it."}
        </p>
        <Button className="w-full" render={<Link href={authRoutes.signIn} />}>
          Go to sign in
        </Button>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Create an account</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {invite ? "Use the email address your invitation was sent to." : "It only takes a moment."}
      </p>
      <SignUpForm invite={invite && String(token)} />
    </>
  );
}
