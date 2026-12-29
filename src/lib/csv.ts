import { fromUnits, SCALE } from "@/lib/money";

/**
 * CSV for downloads (RFC 4180, CRLF line ends, UTF-8 with a BOM so spreadsheet apps read
 * accents right). Text that a spreadsheet would run as a formula (= + - @ at the start) gets a
 * leading apostrophe; plain numbers ("-12.50") are left alone.
 */
export type CsvCell = string | number | null | undefined;

function cell(value: CsvCell) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: CsvCell[][]) {
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** A download response for CSV text. */
export function csvResponse(csv: string, filename: string) {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

const digits = new Map<string, number>();

/** Units as a plain number with the currency's own decimals ("-1234.50"), for spreadsheets. */
export function plainAmount(units: bigint, currency: string): string {
  let places = digits.get(currency);
  if (places === undefined) {
    places = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    digits.set(currency, places);
  }
  // Rounded half away from zero in bigint (never through a float), then written out.
  const step = 10n ** BigInt(Math.max(0, SCALE - places));
  const rounded = ((units < 0n ? -units : units) + step / 2n) / step * step;
  const [whole, fraction] = fromUnits(units < 0n ? -rounded : rounded).split(".");
  return places > 0 ? `${whole}.${fraction.slice(0, places)}` : whole;
}

/** Splits CSV text into rows of fields. The delimiter (`,` `;` or tab) is taken from the first line. */
export const parseCsv = (text: string) => csvLines(text).map((row) => row.cells);

/** The same, with the line of the file each row starts on. */
export function csvLines(text: string) {
  // Some files start with "sep=;", a note to Excel that is no row.
  const all = text.replace(/^\uFEFF/, "");
  const source = all.replace(/^sep=.\r?\n/i, "");
  const header = source.slice(0, source.search(/[\r\n]|$/)).replace(/"[^"]*"/g, "");
  const delimiter = [";", "\t", ","]
    .map((char) => ({ char, count: header.split(char).length }))
    .reduce((best, next) => (next.count > best.count ? next : best)).char;

  const rows: { line: number; cells: string[] }[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let line = source === all ? 1 : 2;
  let start = line;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === "\n" || (char === "\r" && source[i + 1] !== "\n")) line++;
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') field += source[++i];
      else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") {
        i++;
        line++;
      }
      rows.push({ line: start, cells: [...row, field] });
      row = [];
      field = "";
      start = line;
    } else field += char;
  }
  if (field !== "" || row.length > 0) rows.push({ line: start, cells: [...row, field] });
  return rows.filter(({ cells }) => cells.some((cell) => cell.trim() !== ""));
}
