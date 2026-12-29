"use client";

import { Input as BaseInput } from "@base-ui/react/input";

import { cn, type UIProps } from "@/lib/utils";
import { fieldBase } from "./styles";

export function Input({ className, ...props }: UIProps<typeof BaseInput>) {
  return <BaseInput className={cn(fieldBase, "h-9", className)} {...props} />;
}
