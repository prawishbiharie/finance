"use client";

import { Copy, Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** An account number with a copy button. Your own (`masked`) shows only its end until asked for. */
export function AccountNumber({ value, masked = false }: { value: string; masked?: boolean }) {
  const toast = useToast();
  const [shown, setShown] = useState(!masked);
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="mr-1 break-all tabular-nums">{shown ? value : `•••• ${value.slice(-4)}`}</span>
      {masked && (
        <Button variant="ghost" size="icon" className="-my-1 size-7" aria-label={shown ? "Hide account number" : "Show account number"} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="-my-1 size-7"
        aria-label="Copy account number"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast.success("Account number copied");
          } catch {
            toast.error("Couldn't copy. Show the number and copy it by hand.");
          }
        }}
      >
        <Copy className="size-4" />
      </Button>
    </span>
  );
}
