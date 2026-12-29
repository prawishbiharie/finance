import { parseAuditFilters } from "@/lib/audit-filters";
import { auditTable, exportRequest, formatName, tableDownload } from "@/server/exports";

/** The audit log as `?format=csv` (default), `xlsx` or `json`. The filters of the page apply. */
export async function GET(request: Request) {
  const context = await exportRequest(request);
  if ("error" in context) return context.error;
  const { workspaceId, settings, day, params, log } = context;
  const filters = parseAuditFilters(params);
  const table = await auditTable(workspaceId, { ...filters }, settings.timeZone);
  await log("Audit log", formatName(params.get("format")));
  return tableDownload(params.get("format"), table, `audit-log-${day}`);
}
