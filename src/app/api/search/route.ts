import { today } from "@/lib/dates";
import { rateLimitResponse } from "@/lib/rate-limit";
import { openFor } from "@/server/open-for";
import { search } from "@/server/search";
import { getSettings } from "@/server/service";

/** What matches `?q=`, for the search palette. */
export async function GET(request: Request) {
  const limited = await rateLimitResponse(request, "search", { limit: 120, windowMs: 60_000 });
  if (limited) return limited;
  const open = await openFor(request, "viewer", "Sign in to search.");
  if ("error" in open) return open.error;
  const settings = (await getSettings(open.workspaceId))!;
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json(await search(open.workspaceId, q, today(settings.timeZone)));
}
