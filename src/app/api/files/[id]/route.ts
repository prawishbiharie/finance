import { logger } from "@/lib/logger";
import { deleteFiles, getUserFile } from "@/server/files";
import { openFor } from "@/server/open-for";
import { getObject } from "@/server/s3";

/**
 * Streams a stored file to people in its workspace. Buckets stay private and the S3 endpoint never has to
 * be reachable from the browser. `?download=1` forces a download instead of inline preview.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/files/[id]">) {
  const open = await openFor(request, "viewer", "Sign in to open files.");
  if ("error" in open) return open.error;

  const { id } = await ctx.params;
  const file = await getUserFile(open.workspaceId, id);
  if (!file) return new Response("Not found", { status: 404 });

  try {
    const object = await getObject(file.bucket, file.key);
    const download = new URL(request.url).searchParams.has("download");
    const filename = encodeURIComponent(file.name);
    return new Response(object.body, {
      headers: {
        "Content-Type": file.contentType,
        "Content-Length": String(object.contentLength ?? file.size),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${filename}`,
        "Cache-Control": "private, max-age=300",
        // Uploads are limited to images and PDFs (see lib/files.ts); nosniff stops the
        // browser from second-guessing the stored type and running anything else.
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    logger.error({ err: error, fileId: id }, "could not read stored file");
    return new Response("File unavailable", { status: 502 });
  }
}

/** Deletes an upload that isn't part of a transaction (record and object); one that is stays. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/files/[id]">) {
  const open = await openFor(request, "editor", "Sign in to open files.");
  if ("error" in open) return open.error;

  const { id } = await ctx.params;
  if (!(await getUserFile(open.workspaceId, id))) return new Response("Not found", { status: 404 });
  await deleteFiles(open.workspaceId, [id]);
  return new Response(null, { status: 204 });
}
