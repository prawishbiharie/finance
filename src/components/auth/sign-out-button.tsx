"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { authRoutes } from "@/config/routes";
import { authClient } from "@/lib/auth-client";

/** Way out of screens that have no account menu, e.g. when signed in with the wrong address. */
export function SignOutButton() {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      onClick={() =>
        authClient.signOut({
          fetchOptions: {
            onSuccess: () => {
              router.push(authRoutes.afterSignOut);
              router.refresh();
            },
          },
        })
      }
    >
      Sign out
    </Button>
  );
}
