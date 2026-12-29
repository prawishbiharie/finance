import { io } from "next/cache";
import { notFound } from "next/navigation";

import { SignUpCard } from "@/components/settings/sign-up-card";
import { requireSession } from "@/lib/session";
import { isAppOwner, signUpOpen } from "@/server/sign-up";

export const metadata = { title: "Sign-up" };

/** Who can create an account: one setting for the whole app, so only for whoever runs it. */
export default async function SignUpSettingsPage() {
  const { user } = await requireSession();
  await io();
  const [appOwner, open] = await Promise.all([isAppOwner(user.id), signUpOpen()]);
  if (!appOwner) notFound();
  return <SignUpCard open={open} />;
}
