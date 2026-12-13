export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvParseError';
  }
}

export function parseCsv(input: string): ParsedCsv {
  const source = input.replace(/^\uFEFF/, '');

  if (source.trim().length === 0) {
    throw new CsvParseError('CSV file is empty.');
  }

  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  let fieldStarted = false;

  const endField = () => {
    record.push(field);
    field = '';
    fieldStarted = false;
  };

  const endRecord = () => {
    endField();

    if (record.some((value) => value.trim().length > 0)) {
      records.push(record);
    }

    record = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }

      continue;
    }

    if (character === '"') {
      if (fieldStarted) {
        throw new CsvParseError('Unexpected quote in an unquoted field.');
      }

      quoted = true;
      fieldStarted = true;
      continue;
    }

    if (character === ',') {
      endField();
      continue;
    }

    if (character === '\r' || character === '\n') {
      endRecord();

      if (character === '\r' && source[index + 1] === '\n') {
        index += 1;
      }

      continue;
    }

    field += character;
    fieldStarted = true;
  }

  if (quoted) {
    throw new CsvParseError('Unterminated quoted field.');
  }

  if (field.length > 0 || fieldStarted || record.length > 0) {
    endRecord();
  }

  const [headerRow, ...body] = records;

  if (headerRow === undefined) {
    throw new CsvParseError('CSV file has no header row.');
  }

  const headers = headerRow.map((header) => header.trim());

  if (headers.some((header) => header.length === 0)) {
    throw new CsvParseError('CSV headers cannot be empty.');
  }

  if (new Set(headers).size !== headers.length) {
    throw new CsvParseError('CSV headers must be unique.');
  }

  return {
    headers,
    rows: body.map((row) => headers.map((_header, index) => (row[index] ?? '').trim())),
  };
}

export function csvHeaderIndex(headers: string[]): Map<string, number> {
  return new Map(headers.map((header, index) => [header, index]));
}
