import { isIsoDate } from "@/lib/dates";
import { parseEntryFilters } from "@/lib/entry-filters";
import { download, exportRequest, formatName, tableDownload, toQif, transactionsTable } from "@/server/exports";

/**
 * Transactions as `?format=csv` (default), `xlsx`, `json` or `qif`, with the same filters as the
 * transactions page (`?q=&type=&from=…`). QIF follows the dates and account only.
 */
export async function GET(request: Request) {
  const context = await exportRequest(request);
  if ("error" in context) return context.error;
  const { workspaceId, day, params, log } = context;

  // The list ignores a date it can't read; a download would silently hold the wrong period.
  const bad = ["from", "to"].find((key) => params.get(key) && !isIsoDate(params.get(key)!));
  if (bad) return Response.json({ error: `“${bad}” must be a date like 2026-01-31.` }, { status: 400 });

  // Every match, not one page of them: the page number is ignored.
  const filters = parseEntryFilters(params);
  await log("Transactions", formatName(params.get("format")));
  if (params.get("format") === "qif") return download(await toQif(workspaceId, filters), `transactions-${day}.qif`, "application/qif; charset=utf-8");
  return tableDownload(params.get("format"), await transactionsTable(workspaceId, filters, day), `transactions-${day}`);
}
