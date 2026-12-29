import { logger } from "@/lib/logger";
import { rateLimitResponse } from "@/lib/rate-limit";
import { saveUpload, toUploadedFile, UploadError } from "@/server/files";
import { openFor } from "@/server/open-for";
import { storageEnabled } from "@/server/s3";

/**
 * Upload one receipt or document (multipart field `file`) into the bucket.
 * Uploads go through this Route Handler rather than a Server Action, whose body limit is 1 MB.
 * The file is stored and recorded right away; the transaction links it when its form is saved.
 */
export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, "upload", { limit: 60, windowMs: 60_000 });
  if (limited) return limited;

  const open = await openFor(request, "editor", "Sign in to upload files.");
  if ("error" in open) return open.error;

  if (!storageEnabled) {
    return Response.json({ error: "Attaching files is switched off on this server." }, { status: 503 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Attach a file in the `file` field." }, { status: 400 });

  try {
    const saved = await saveUpload(open.workspaceId, file);
    return Response.json({ file: toUploadedFile(saved) }, { status: 201 });
  } catch (error) {
    if (error instanceof UploadError) return Response.json({ error: error.message }, { status: 400 });
    logger.error({ err: error }, "upload failed");
    return Response.json({ error: "Could not store the file. Try again." }, { status: 502 });
  }
}
