import { revalidatePath } from "next/cache";

import { BACKUP_MAX_BYTES, BackupError, setupParts, type SetupPart } from "@/lib/backup";
import { formatBytes } from "@/lib/files";
import { standardFormat } from "@/lib/format";
import { logger } from "@/lib/logger";
import { rateLimitResponse } from "@/lib/rate-limit";
import { asActor } from "@/server/audit";
import { mergeSetup, readBackup, restoreBackup, summarizeBackup } from "@/server/backup";
import { openFor } from "@/server/open-for";
import { TooLargeError, withUpload } from "@/server/upload-source";

const refuse = (error: string, status = 400) => Response.json({ error }, { status });

/**
 * Reads an uploaded backup (the request's body). `?mode=check` only says what is in it,
 * `mode=merge` adds the chosen `part`s, `mode=replace` puts the backup in place of everything.
 */
export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, "restore", { limit: 10, windowMs: 60_000 });
  if (limited) return limited;
  // A Route Handler has no cross-site check of its own, unlike a Server Action.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return refuse("That request came from another site.", 403);

  const params = new URL(request.url).searchParams;
  const mode = params.get("mode");
  // Wiping the books is the owner's to do, not an invited member's.
  const open = await openFor(request, mode === "replace" ? "owner" : "editor", "Sign in to import.");
  if ("error" in open) return open.error;
  const { workspaceId, person } = open;
  if (mode === "replace" && params.get("confirm") !== "REPLACE") return refuse("Type REPLACE to confirm.");
  const parts = params.getAll("part").filter((part): part is SetupPart => Object.hasOwn(setupParts, part));
  if (mode === "merge" && parts.length === 0) return refuse("Choose what to bring in.");

  try {
    return await withUpload(request, BACKUP_MAX_BYTES, async (source) => {
      if (source.size === 0) return refuse("Choose a backup file.");
      const { backup, receipts } = await readBackup(source);
      if (mode === "check") return Response.json({ summary: summarizeBackup(backup, receipts) });
      if (mode === "merge") {
        const result = await asActor(person, () => mergeSetup(workspaceId, backup, parts));
        revalidatePath("/", "layout");
        return Response.json(result);
      }
      if (mode === "replace") {
        await asActor(person, () => restoreBackup(workspaceId, backup, receipts));
        revalidatePath("/", "layout");
        return Response.json({ ok: true });
      }
      return refuse("Unknown request.");
    });
  } catch (error) {
    if (error instanceof TooLargeError) return refuse(`That file is larger than ${formatBytes(BACKUP_MAX_BYTES, standardFormat)}.`, 413);
    if (error instanceof BackupError) return refuse(error.message);
    logger.error({ err: error }, "backup import failed");
    return refuse("Nothing was changed: the backup could not be restored.", 500);
  }
}
