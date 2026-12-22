import type {
  WhatsappImportCommitResponse,
  WhatsappImportListQuery,
  WhatsappImportListResponse,
  WhatsappImportMapping,
  WhatsappImportPreviewResponse,
  WhatsappImportRejectedRow,
  WhatsappImportSummary,
} from '@rbm/contracts';
import { Prisma } from '../../generated/prisma/client.js';

import type { Db } from '../../lib/db.js';
import { CsvParseError, csvHeaderIndex, parseCsv } from '../../lib/csv.js';
import { ApiError } from '../../lib/errors.js';
import { getWhatsappAccountId } from './account-context.js';
import { getWhatsappAudienceId } from './audience-context.js';
import { assertActiveWhatsappAudience } from './audiences.js';
import { normalizePhoneE164 } from '../../lib/phone.js';
import { normalizeWhatsappTags } from './contacts.js';

const maximumRows = 10_000;
const rejectedLimit = 100;
const contactFields = new Set(['phone', 'full_name', 'email', 'city']);

interface Candidate {
  rowNumber: number;
  phone: string | null;
  sourcePhone: string;
  fullName: string;
  email: string | null;
  city: string | null;
  attributes: Record<string, string>;
}

interface RejectedInput {
  row: number;
  phone: string | null;
  reason: WhatsappImportRejectedRow['reason'];
}

interface ClassifiedRows {
  rowsTotal: number;
  candidates: Candidate[];
  rejected: RejectedInput[];
  missingName: number;
  invalid: number;
}

function decodeFile(buffer: Buffer): string {
  return buffer.toString('utf8');
}

function parseUploadedCsv(buffer: Buffer): {
  headers: string[];
  rows: string[][];
  headerIndex: Map<string, number>;
} {
  let parsed;

  try {
    parsed = parseCsv(decodeFile(buffer));
  } catch (error) {
    if (error instanceof CsvParseError) {
      throw ApiError.validation([{ field: 'file', issue: error.message }]);
    }

    throw error;
  }

  if (parsed.rows.length > maximumRows) {
    throw ApiError.validation([
      { field: 'file', issue: `must contain at most ${maximumRows} data rows` },
    ]);
  }

  return {
    ...parsed,
    headerIndex: csvHeaderIndex(parsed.headers),
  };
}

function assertHeadersPresent(mapping: WhatsappImportMapping, headerIndex: Map<string, number>) {
  const missing = Object.values(mapping).filter((header) => !headerIndex.has(header));

  if (missing.length > 0) {
    throw new ApiError('CSV_HEADER_MISMATCH', 'A mapped column is missing from the CSV file.', {
      fields: missing.map((header) => ({
        field: 'mapping',
        issue: `header "${header}" is not in the file`,
      })),
    });
  }
}

function readCell(
  row: string[],
  headerIndex: Map<string, number>,
  header: string | undefined,
): string {
  if (header === undefined) {
    return '';
  }

  return row[headerIndex.get(header) ?? -1] ?? '';
}

function classifyRows(
  rows: string[][],
  mapping: WhatsappImportMapping,
  headerIndex: Map<string, number>,
): ClassifiedRows {
  const candidates: Candidate[] = [];
  const rejected: RejectedInput[] = [];
  const seenPhones = new Set<string>();
  let missingName = 0;
  let invalid = 0;

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const sourcePhone = readCell(row, headerIndex, mapping.phone);
    const fullName = readCell(row, headerIndex, mapping.full_name);
    const phone = normalizePhoneE164(sourcePhone);
    const noName = fullName.length === 0;

    if (noName) {
      missingName += 1;
      invalid += 1;
      rejected.push({
        row: rowNumber,
        phone: phone ?? (sourcePhone.length > 0 ? sourcePhone : null),
        reason: 'MISSING_NAME',
      });
      return;
    }

    if (phone === null) {
      invalid += 1;
      rejected.push({
        row: rowNumber,
        phone: sourcePhone.length > 0 ? sourcePhone : null,
        reason: 'PHONE_NOT_NORMALISABLE',
      });
      return;
    }

    if (seenPhones.has(phone)) {
      rejected.push({ row: rowNumber, phone, reason: 'DUPLICATE_IN_FILE' });
      return;
    }

    seenPhones.add(phone);
    const attributes = Object.fromEntries(
      Object.entries(mapping)
        .filter(([field]) => !contactFields.has(field))
        .flatMap(([field, header]) => {
          const value = readCell(row, headerIndex, header);
          return value.length > 0 ? [[field, value]] : [];
        }),
    );

    const email = readCell(row, headerIndex, mapping.email);
    const city = readCell(row, headerIndex, mapping.city);

    candidates.push({
      rowNumber,
      phone,
      sourcePhone,
      fullName,
      email: email.length > 0 ? email.toLowerCase() : null,
      city: city.length > 0 ? city : null,
      attributes,
    });
  });

  return {
    rowsTotal: rows.length,
    candidates,
    rejected,
    missingName,
    invalid,
  };
}

async function findExistingPhones(db: Db, phones: string[]): Promise<Set<string>> {
  const existing = new Set<string>();

  for (let index = 0; index < phones.length; index += 1000) {
    const chunk = phones.slice(index, index + 1000);
    const rows = await db.wa_contacts.findMany({
      where: { account_id: getWhatsappAccountId(), phone_e164: { in: chunk } },
      select: { phone_e164: true },
    });

    for (const row of rows) {
      existing.add(row.phone_e164);
    }
  }

  return existing;
}

function rejectedProjection(rejected: RejectedInput[]): WhatsappImportRejectedRow[] {
  return rejected
    .slice(0, rejectedLimit)
    .map((row) => ({ row: row.row, phone: row.phone, reason: row.reason }));
}

export async function previewWhatsappImport(
  db: Db,
  buffer: Buffer,
  mapping: WhatsappImportMapping,
): Promise<WhatsappImportPreviewResponse> {
  const parsed = parseUploadedCsv(buffer);
  assertHeadersPresent(mapping, parsed.headerIndex);
  const classified = classifyRows(parsed.rows, mapping, parsed.headerIndex);
  const existing = await findExistingPhones(
    db,
    classified.candidates.map((candidate) => candidate.phone as string),
  );
  const duplicatesExisting = classified.candidates.filter((candidate) =>
    existing.has(candidate.phone as string),
  );
  const importable = classified.candidates.filter(
    (candidate) => !existing.has(candidate.phone as string),
  );

  return {
    headers: parsed.headers,
    rows_total: classified.rowsTotal,
    importable: importable.length,
    duplicates_in_file: classified.rejected.filter((row) => row.reason === 'DUPLICATE_IN_FILE')
      .length,
    duplicates_existing: duplicatesExisting.length,
    invalid: classified.invalid,
    no_opt_in: importable.length,
    missing_name: classified.missingName,
    sample: importable.slice(0, 5).map((candidate) => ({
      phone_e164: candidate.phone as string,
      full_name: candidate.fullName,
    })),
    rejected: rejectedProjection([
      ...classified.rejected,
      ...duplicatesExisting.map((candidate) => ({
        row: candidate.rowNumber,
        phone: candidate.phone,
        reason: 'DUPLICATE_EXISTING' as const,
      })),
    ]),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export async function commitWhatsappImport(
  db: Db,
  buffer: Buffer,
  mapping: WhatsappImportMapping,
  fileName: string,
  fileSizeBytes: number,
  optIn: boolean,
  tags: string[],
): Promise<WhatsappImportCommitResponse> {
  const accountId = getWhatsappAccountId();
  const audienceId = getWhatsappAudienceId();
  const normalizedTags = normalizeWhatsappTags(tags);

  await assertActiveWhatsappAudience(db, accountId, audienceId);

  if (normalizedTags.length > 0) {
    await db.wa_tags.createMany({
      data: normalizedTags.map((tag) => ({ account_id: accountId, tag })),
      skipDuplicates: true,
    });
  }

  await db.wa_imports.updateMany({
    where: {
      account_id: accountId,
      status: 'running',
      created_at: { lt: new Date(Date.now() - 10 * 60_000) },
    },
    data: { status: 'failed', finished_at: new Date() },
  });

  let importRow;

  try {
    importRow = await db.wa_imports.create({
      data: {
        account_id: accountId,
        audience_id: audienceId,
        file_name: fileName,
        file_size_bytes: fileSizeBytes,
        mapping,
        tags: normalizedTags,
        rows_total: 0,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError('IMPORT_IN_PROGRESS', 'Another contact import is already running.');
    }

    throw error;
  }

  try {
    const parsed = parseUploadedCsv(buffer);
    assertHeadersPresent(mapping, parsed.headerIndex);
    const classified = classifyRows(parsed.rows, mapping, parsed.headerIndex);
    const existing = await findExistingPhones(
      db,
      classified.candidates.map((candidate) => candidate.phone as string),
    );
    const importable = classified.candidates.filter(
      (candidate) => !existing.has(candidate.phone as string),
    );
    const duplicatesExisting = classified.candidates.length - importable.length;
    const duplicateInFile = classified.rejected.filter(
      (row) => row.reason === 'DUPLICATE_IN_FILE',
    ).length;

    const created = await db.wa_contacts.createMany({
      data: importable.map((candidate) => ({
        account_id: accountId,
        audience_id: audienceId,
        phone_e164: candidate.phone as string,
        full_name: candidate.fullName,
        email: candidate.email,
        city: candidate.city,
        tags: normalizedTags,
        attributes: candidate.attributes,
        opt_in: optIn,
        opt_in_source: 'csv',
      })),
      skipDuplicates: true,
    });

    const skipped = duplicateInFile + duplicatesExisting + (importable.length - created.count);
    const status = skipped > 0 || classified.invalid > 0 ? 'partial' : 'completed';
    const rejected = [
      ...classified.rejected,
      ...classified.candidates
        .filter((candidate) => existing.has(candidate.phone as string))
        .map((candidate) => ({
          row: candidate.rowNumber,
          phone: candidate.phone,
          reason: 'DUPLICATE_EXISTING' as const,
        })),
    ];

    await db.wa_imports.update({
      where: { id: importRow.id },
      data: {
        rows_total: classified.rowsTotal,
        imported: created.count,
        skipped,
        invalid: classified.invalid,
        rejected_sample: rejectedProjection(rejected) as never,
        status,
        finished_at: new Date(),
      },
    });

    return {
      import_id: importRow.id,
      imported: created.count,
      skipped,
      invalid: classified.invalid,
      tags: normalizedTags,
      rejected: rejectedProjection(rejected),
    };
  } catch (error) {
    await db.wa_imports.update({
      where: { id: importRow.id },
      data: { status: 'failed', finished_at: new Date() },
    });
    throw error;
  }
}

function toImportSummary(row: {
  id: string;
  file_name: string;
  rows_total: number;
  imported: number;
  skipped: number;
  invalid: number;
  tags: string[];
  status: string;
  created_at: Date;
}): WhatsappImportSummary {
  return {
    import_id: row.id,
    file_name: row.file_name,
    rows_total: row.rows_total,
    imported: row.imported,
    skipped: row.skipped,
    invalid: row.invalid,
    tags: row.tags,
    status: row.status as WhatsappImportSummary['status'],
    created_at: row.created_at.toISOString(),
  };
}

export async function listWhatsappImports(
  db: Db,
  query: WhatsappImportListQuery,
): Promise<WhatsappImportListResponse> {
  const accountId = getWhatsappAccountId();
  const where = { account_id: accountId, audience_id: getWhatsappAudienceId() };
  const [total, rows] = await Promise.all([
    db.wa_imports.count({ where }),
    db.wa_imports.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(toImportSummary),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}
