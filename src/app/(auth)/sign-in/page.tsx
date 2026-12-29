import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";

import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { SignInForm } from "@/components/auth/auth-forms";
import { authRoutes, inviteToken } from "@/config/routes";
import { signUpOpen } from "@/server/sign-up";

export const metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <>
      <RedirectIfSignedIn />
      <Suspense fallback={<Heading />}>
        <InviteHeading searchParams={searchParams} />
      </Suspense>
      {/* useSearchParams requires a Suspense boundary. */}
      <Suspense>
        <SignInForm
          signUp={
            <Suspense>
              <SignUpLink searchParams={searchParams} />
            </Suspense>
          }
        />
      </Suspense>
    </>
  );
}

function Heading({ title = "Welcome back", text = "Sign in to your account." }: { title?: string; text?: string }) {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">{title}</h1>
      <p className="mb-6 text-sm text-muted-foreground">{text}</p>
    </>
  );
}

/** Someone who opened an invitation may well have no account yet. */
async function InviteHeading({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  if (!inviteToken((await searchParams).next)) return <Heading />;
  return <Heading title="You’re invited" text="Sign in to join, or sign up if you have no account yet." />;
}

/** Left out while sign-up is closed, except for someone who came from an invitation. */
async function SignUpLink({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const invite = inviteToken((await searchParams).next);
  await io();
  if (!invite && !(await signUpOpen())) return null;
  return (
    <p className="text-center text-sm text-muted-foreground">
      No account?{" "}
      <Link
        href={invite ? `${authRoutes.signUp}?invite=${invite}` : authRoutes.signUp}
        className="font-medium text-foreground underline-offset-4 hover:underline"
      >
        Sign up
      </Link>
    </p>
  );
}
