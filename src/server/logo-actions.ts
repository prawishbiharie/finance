"use server";

import type { ActionResult } from "@/lib/action";
import { logger } from "@/lib/logger";
import { websiteOf } from "@/lib/payee-picture";
import { getSession } from "@/lib/session";
import { siteLogo } from "@/server/site-logo";

/** The icon of a payee's website, as a data URL. Saves nothing: the form does, once you like it. */
export async function fetchPayeeLogo(website: string): Promise<ActionResult<string>> {
  if (!(await getSession())) return { ok: false, error: "You need to be signed in." };
  const address = typeof website === "string" && website.length <= 200 ? websiteOf(website) : null;
  if (!address) return { ok: false, error: "Enter the website first, such as example.com." };
  try {
    const logo = await siteLogo(address);
    return logo ? { ok: true, data: logo } : { ok: false, error: "No logo found there. Upload a picture instead." };
  } catch (error) {
    logger.warn({ err: error }, "could not fetch a payee's logo");
    return { ok: false, error: "That website couldn't be reached." };
  }
}
