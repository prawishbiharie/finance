import { pictureResponse } from "@/server/picture-response";
import { getPayee } from "@/server/queries";
import { openFor } from "@/server/open-for";

/** One payee's picture. The address says of which workspace: the browser keeps it, and another one may have a payee of the same name. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const open = await openFor(request, "viewer", "Sign in to see this.", params.get("workspace") ?? "");
  if ("error" in open) return open.error;
  return pictureResponse((await getPayee(open.workspaceId, params.get("name") ?? ""))?.picture);
}
