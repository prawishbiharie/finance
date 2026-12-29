import { cookies } from "next/headers";

import { DisplaySettings } from "@/components/settings/display-settings";
import { GETTING_STARTED_COOKIE, isDismissed } from "@/lib/getting-started";
import { requireFinance } from "@/server/queries";

export const metadata = { title: "Display" };

export default async function DisplayPage() {
  const [{ workspaceId }, store] = await Promise.all([requireFinance(), cookies()]);
  const setupHidden = isDismissed(store.get(GETTING_STARTED_COOKIE)?.value, workspaceId);
  return <DisplaySettings setupHidden={setupHidden} />;
}
