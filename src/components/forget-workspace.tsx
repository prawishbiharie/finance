"use client";

import { useEffect } from "react";

import { WORKSPACE_COOKIE } from "@/lib/workspaces";

/** On the sign-in screens: whoever signs in next starts in the workspace they had open last themself. */
export function ForgetWorkspace() {
  useEffect(() => {
    document.cookie = `${WORKSPACE_COOKIE}=; path=/; max-age=0; samesite=lax`;
  }, []);
  return null;
}
