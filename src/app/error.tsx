"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { noAnswer } from "@/lib/connection";
import { captureException } from "@/lib/monitoring";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  const problem = noAnswer(error);
  const digest = error instanceof Object && "digest" in error ? String(error.digest) : undefined;

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">{problem?.title ?? "Something went wrong"}</h1>
      <p className="text-sm text-muted-foreground">
        {problem?.description ?? "An unexpected error occurred."}
        {digest && (
          <>
            {" "}
            Reference: <code className="font-mono">{digest}</code>
          </>
        )}
      </p>
      <Button onClick={() => retry()}>Try again</Button>
    </main>
  );
}
