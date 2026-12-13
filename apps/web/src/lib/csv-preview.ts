export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export class CsvPreviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvPreviewError';
  }
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (character === '"') {
      quoted = true;
      continue;
    }

    if (character === ',') {
      row.push(cell);
      cell = '';
      continue;
    }

    if (character === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }

    if (character === '\r') {
      continue;
    }

    cell += character;
  }

  if (quoted) {
    throw new CsvPreviewError('The CSV has an unclosed quoted cell.');
  }

  row.push(cell);
  rows.push(row);

  return rows.filter((item) => item.some((value) => value.trim() !== ''));
}

export function parseCsvPreview(text: string): ParsedCsv {
  const parsed = parseCsv(text);

  if (parsed.length === 0) {
    throw new CsvPreviewError('The CSV is empty.');
  }

  const headerRow = parsed[0];

  if (headerRow === undefined) {
    throw new CsvPreviewError('The CSV has no header row.');
  }

  const headers = headerRow.map((header) => header.trim());

  if (headers.some((header) => header === '')) {
    throw new CsvPreviewError('Every CSV column needs a header.');
  }

  const seen = new Set<string>();

  for (const header of headers) {
    if (seen.has(header)) {
      throw new CsvPreviewError(`The CSV has more than one "${header}" column.`);
    }
    seen.add(header);
  }

  const rows = parsed.slice(1).map((item) => headers.map((_, index) => item[index] ?? ''));

  return { headers, rows };
}
