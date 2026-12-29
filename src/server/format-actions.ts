"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { user } from "@/db/schema/auth";
import type { ActionResult } from "@/lib/action";
import { dateFormats, numberFormats, weekStarts, type FormatSettings } from "@/lib/format";
import { getSession } from "@/lib/session";

const keysOf = <T extends object>(options: T) => Object.keys(options) as (keyof T & string)[];

const formatsSchema = z
  .object({
    dateFormat: z.enum(keysOf(dateFormats)),
    numberFormat: z.enum(keysOf(numberFormats)),
    weekStart: z.number().refine((day) => Object.hasOwn(weekStarts, day)),
  })
  .partial()
  .refine((chosen) => Object.values(chosen).some((value) => value !== undefined));

/** Saves how this person wants dates and amounts written; what isn't given stays as it is. */
export async function updateFormats(input: Partial<FormatSettings>): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "You need to be signed in." };
  const parsed = formatsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That format doesn’t exist." };

  await db.update(user).set(parsed.data).where(eq(user.id, session.user.id));
  revalidatePath("/", "layout");
  return { ok: true };
}
