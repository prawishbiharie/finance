import { io } from "next/cache";

import { SetPayeePictures } from "@/components/payee-pictures";
import { getCurrentSession } from "@/lib/session";
import { payeePictures } from "@/server/queries";
import { openWorkspace } from "@/server/workspaces";

export async function PayeePicturesLoader() {
  const session = await getCurrentSession();
  // Before any query: opening a database connection draws a random value.
  await io();
  const workspace = session && (await openWorkspace(session.user.id));
  if (!workspace) return null;
  return <SetPayeePictures workspaceId={workspace.id} pictures={await payeePictures(workspace.id)} />;
}
