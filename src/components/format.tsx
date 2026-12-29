"use client";

import { createContext, use, useEffect } from "react";

import { formatFor, setCurrentFormat, standardFormat, type FormatSettings } from "@/lib/format";

const FormatContext = createContext<FormatSettings>(standardFormat.settings);

/** The person's date and number formats and first day of the week, for everything inside the signed-in area. */
export function FormatProvider({ settings, children }: { settings: FormatSettings; children: React.ReactNode }) {
  // For what forms say when they check what was typed, which happens outside rendering.
  useEffect(() => setCurrentFormat(() => formatFor(settings)), [settings]);
  return <FormatContext value={settings}>{children}</FormatContext>;
}

/** How to write dates and amounts in a Client Component. */
export const useFormat = () => formatFor(use(FormatContext));
