import { Suspense } from "react";

import { redirectIfSignedIn } from "@/lib/session";

async function Check() {
  await redirectIfSignedIn();
  return null;
}

/** Drop into sign-in / sign-up pages: signed-in users are sent on to the app. */
export function RedirectIfSignedIn() {
  return (
    <Suspense>
      <Check />
    </Suspense>
  );
}
