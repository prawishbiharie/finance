import { auth } from "@/lib/auth";
import { avatarKey } from "@/server/avatar";
import { bucket, getObject, storageEnabled } from "@/server/s3";

/** The signed-in user's own profile picture. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (!storageEnabled || !session.user.image) return new Response("Not found", { status: 404 });
  try {
    const object = await getObject(bucket, avatarKey(session.user.id));
    return new Response(object.body, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
