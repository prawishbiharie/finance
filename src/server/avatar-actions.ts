"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import type { ActionResult } from "@/lib/action";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { getSession } from "@/lib/session";
import { avatarKey } from "@/server/avatar";
import { bucket, deleteObject, putObject, storageEnabled } from "@/server/s3";

/** Pictures arrive already cut to a small square by the browser. */
const maxBytes = 300 * 1024;

/** Saves (with `picture`) or removes the signed-in user's profile picture. */
export async function setAvatar(form: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "You need to be signed in." };
  if (!storageEnabled) return { ok: false, error: "File storage is not configured." };

  const picture = form.get("picture");
  try {
    let image: string | null = null;
    if (picture instanceof File) {
      const body = new Uint8Array(await picture.arrayBuffer());
      // Judged by its first bytes, not by what the upload says it is: only JPEG is stored.
      if (body.length > maxBytes || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) {
        return { ok: false, error: "That picture couldn't be used. Try another one." };
      }
      await putObject({ bucket, key: avatarKey(session.user.id), body, contentType: "image/jpeg" });
      // The version makes the browser fetch the new picture.
      image = `/api/avatar?v=${Date.now()}`;
    } else {
      await deleteObject(bucket, avatarKey(session.user.id));
    }
    await auth.api.updateUser({ headers: await headers(), body: { image } });
  } catch (error) {
    logger.error({ err: error }, "could not save the profile picture");
    return { ok: false, error: "Something went wrong. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
