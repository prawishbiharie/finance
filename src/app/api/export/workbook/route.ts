import { exportRequest, workbook, workbookSheets, xlsxDownload } from "@/server/exports";

/** An Excel workbook of the lists named in `?sheet=` (all of them when none is). */
export async function GET(request: Request) {
  const context = await exportRequest(request);
  if ("error" in context) return context.error;
  const { workspaceId, settings, day, params, log } = context;
  const asked = params.getAll("sheet");
  const sheets = workbookSheets.filter((sheet) => asked.length === 0 || asked.includes(sheet));
  if (sheets.length === 0) return Response.json({ error: "Choose at least one sheet." }, { status: 400 });
  await log(`Workbook: ${sheets.join(", ")}`, "Excel");
  return xlsxDownload(await workbook(workspaceId, [...sheets], day, settings.baseCurrency), `finance-${day}`);
}
