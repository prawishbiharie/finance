import { isIsoDate } from "@/lib/dates";
import { balancesTable, exportRequest, formatName, tableDownload } from "@/server/exports";

/**
 * Account balances at the end of `?date=` (default today), as `?format=csv` (default), `xlsx` or
 * `json`. Liabilities show what is owed as a positive amount, like the accounts page.
 */
export async function GET(request: Request) {
  const context = await exportRequest(request);
  if ("error" in context) return context.error;
  const { workspaceId, settings, params, log } = context;
  const requested = params.get("date");
  const day = isIsoDate(requested) ? requested : context.day;
  await log("Balances", formatName(params.get("format")));
  return tableDownload(params.get("format"), await balancesTable(workspaceId, day, settings.baseCurrency), `balances-${day}`);
}
