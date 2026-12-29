"use client";

import { useEffect } from "react";

import { useToast } from "@/components/ui/toast";
import { noAnswer } from "@/lib/connection";

/** Says so when a request never got an answer, wherever it was made. Forms show what the server answers. */
export function ConnectionErrors() {
  const toast = useToast();
  useEffect(() => {
    const show = (event: PromiseRejectionEvent) => {
      const problem = noAnswer(event.reason);
      if (problem) toast.error(problem.title, problem.description);
    };
    window.addEventListener("unhandledrejection", show);
    return () => window.removeEventListener("unhandledrejection", show);
  }, [toast]);
  return null;
}
