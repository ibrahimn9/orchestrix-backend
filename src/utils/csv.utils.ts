/**
 * Minimal RFC 4180 CSV parser: quoted fields, escaped quotes ("") and line
 * breaks inside quotes. The delimiter is auto-detected from the header line,
 * because Excel in French (the norm in Algeria) saves CSV with ";".
 */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, ''); // Excel's UTF-8 BOM
  const headerLine = input.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (headerLine.match(/;/g)?.length ?? 0) > (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (inQuotes) {
      if (c === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop fully empty lines (e.g. trailing newlines from Excel)
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/** "2 500", "2500,00", "2.500,50" → number; empty → null; garbage → NaN */
export function parseLocaleNumber(raw: string | undefined): number | null {
  const value = (raw ?? '').replace(/[\s  ]|DA|DZD/gi, '');
  if (value === '') return null;
  // "2.500,50": dot = thousands, comma = decimals
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : value;
  return Number(normalized);
}
