import "server-only";

/** A picture that is kept as a data URL, as the answer to a request for it. */
export function pictureResponse(picture: string | null | undefined) {
  if (!picture) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(picture.slice(picture.indexOf(",") + 1), "base64"), {
    // The address carries a version, so a new picture has a new address.
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
