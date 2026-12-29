import { openFor } from "@/server/open-for";
import { pictureResponse } from "@/server/picture-response";
import { workspacePicture } from "@/server/workspaces";

/** A workspace's picture, for those who can open it. */
export async function GET(request: Request) {
  const open = await openFor(request, "viewer", "Sign in to see this.", new URL(request.url).searchParams.get("workspace") ?? "");
  if ("error" in open) return open.error;
  return pictureResponse(await workspacePicture(open.workspaceId));
}
