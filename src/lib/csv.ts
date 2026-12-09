// Minimal RFC 4180 CSV, enough for the export/import round trip and files re-saved by spreadsheets.

export type CsvValue = string | number | null;

/** Quotes a field only when it holds a comma, quote or line break. null is written as an empty field. */
function field(value: CsvValue): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: CsvValue[][]): string {
  return rows.map((row) => row.map(field).join(",") + "\r\n").join("");
}

/** Accepts LF or CRLF line endings and a leading byte-order mark; skips blank lines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endRow = () => {
    row.push(value);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    value = "";
  };

  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') value += text[++i];
      else quoted = false;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(value);
      value = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      value += c;
    }
  }
  if (quoted) throw new Error("Unterminated quoted field");
  if (value !== "" || row.length) endRow();
  return rows;
}
