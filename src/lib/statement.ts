/** The bank file formats that say what each field is: OFX/QFX and QIF. Safe to import anywhere. */

/** A transaction as the file has it; dates and amounts are still text. */
export type StatementRow = { date: string; amount: string; payee: string; description: string };
/** One account's transactions; a QIF file can hold several. */
export type Statement = { name: string; rows: StatementRow[] };

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|apos|#\d+);/g, (_, name: string) =>
    name.startsWith("#") ? String.fromCodePoint(Math.min(Number(name.slice(1)), 0x10ffff)) : entities[name],
  );

/** OFX 1 (SGML, tags left open) and OFX 2 (XML) alike. */
export function parseOfx(text: string): Statement[] {
  // One statement per account block; a file without them is one statement.
  const blocks = text.split(/(?=<(?:STMTRS|CCSTMTRS)>)/i);
  return blocks.flatMap((block) => {
    const rows = [...block.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi)].map(([, body]) => {
      const field = (tag: string) => decode(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(body)?.[1].trim() ?? "");
      const payee = field("NAME") || field("PAYEE");
      return { date: field("DTPOSTED").slice(0, 8), amount: field("TRNAMT"), payee, description: field("MEMO") || payee };
    });
    const name = /<ACCTID>([^<\r\n]*)/i.exec(block)?.[1].trim() ?? "";
    return rows.length ? [{ name: name ? `Account ${name.slice(-4)}` : "Account", rows }] : [];
  });
}

export function parseQif(text: string): Statement[] {
  const statements = new Map<string, StatementRow[]>();
  let section = "";
  let account = "Account";
  let record: Record<string, string> = {};
  for (const line of text.replace(/^\uFEFF/, "").split(/\r\n?|\n/)) {
    if (!line) continue;
    if (line.startsWith("!")) {
      // "!Option:…" switches say nothing about what follows.
      if (!/^!(option|clear)/i.test(line)) section = line.slice(1).trim().toLowerCase();
      record = {};
    } else if (line !== "^") {
      // Split lines (S, E, $) are left out: the total is what moved.
      record[line[0]] ??= line.slice(1).trim();
    } else {
      if (section === "account") account = record.N || account;
      else if (/^type:(bank|cash|ccard|oth a|oth l)$/.test(section) && record.D) {
        const rows = statements.get(account) ?? [];
        rows.push({
          // "12/31'26" and " 1/ 5/2026" are both in use.
          date: record.D.replace(/'/g, "/").replace(/\s+/g, ""),
          amount: record.T ?? record.U ?? "",
          payee: record.P ?? "",
          description: record.M || record.P || "",
        });
        statements.set(account, rows);
      }
      record = {};
    }
  }
  return [...statements].map(([name, rows]) => ({ name, rows }));
}

/** A statement as a header and rows, so it goes through the same reading as a CSV file. */
export function statementTable({ rows }: Statement) {
  return {
    header: ["Date", "Description", "Payee", "Amount"],
    // Banks pad amounts ("12.5000"), which would read as more decimals than money has. Only with four
    // or more: "1,000" is a thousand, never one.
    rows: rows.map((row) => [row.date, row.description, row.payee, row.amount.replace(/[.,]\d{4,}$/, (part) => part.slice(0, 3) + part.slice(3).replace(/0+$/, ""))]),
  };
}
