"use server";

import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import type { ActionResult } from "@/lib/action";
import { auth } from "@/lib/auth";
import { getSession } from "@/lib/session";
import { profileSchema, type ProfileValues } from "@/lib/schemas";

export async function updateProfile(input: ProfileValues): Promise<ActionResult> {
  // Server Actions are public endpoints: authorize and validate every call.
  const session = await getSession();
  if (!session) return { ok: false, error: "You need to be signed in." };

  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  try {
    // Through Better Auth rather than the table, so its hooks and session data stay in sync.
    await auth.api.updateUser({ headers: await headers(), body: parsed.data });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: error.message };
    throw error;
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
