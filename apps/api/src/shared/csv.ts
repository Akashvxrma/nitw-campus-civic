// RFC 4180 cells with the spreadsheet formula guard (OWASP CSV injection).
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  // Numbers stay numbers; only text can smuggle a formula.
  const text = typeof value === 'string' && FORMULA_PREFIX.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const csvLine = (cells: readonly (string | number | null)[]) => `${cells.map(csvCell).join(',')}\r\n`;
