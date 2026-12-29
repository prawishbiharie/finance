import { Readable } from "node:stream";

import { RECEIPTS_MAX_BYTES } from "@/lib/backup";
import { toCsv } from "@/lib/csv";
import { zipStream } from "@/lib/zip";
import { backupFiles, receiptsSize } from "@/server/backup";
import { balancesTable, download, exportRequest, transactionsTable } from "@/server/exports";

/**
 * A full backup: the data this app restores from, the receipts (`?receipts=1`), and spreadsheets
 * of the transactions and balances so it can be read without the app. Sent as it is made, so many
 * receipts take time rather than memory.
 */
export async function GET(request: Request) {
  const context = await exportRequest(request);
  if ("error" in context) return context.error;
  const { workspaceId, settings, day, params, log } = context;
  const receipts = params.get("receipts") === "1";
  if (receipts && (await receiptsSize(workspaceId)).bytes > RECEIPTS_MAX_BYTES) {
    return Response.json({ error: "The receipts are too large for one backup. Download it without them." }, { status: 413 });
  }
  await log(receipts ? "Full backup with receipts" : "Full backup without receipts", "ZIP");
  const [backup, transactions, balances] = await Promise.all([
    backupFiles(workspaceId, { receipts }),
    transactionsTable(workspaceId, {}, day),
    balancesTable(workspaceId, day, settings.baseCurrency),
  ]);
  async function* files() {
    yield { name: "transactions.csv", data: Buffer.from(toCsv(transactions.rows)) };
    yield { name: "balances.csv", data: Buffer.from(toCsv(balances.rows)) };
    yield* backup.files();
  }
  const body = Readable.toWeb(Readable.from(zipStream(files()))) as ReadableStream<Uint8Array>;
  return download(body, `finance-backup-${day}.zip`, "application/zip");
}
