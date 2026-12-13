import type {
  SchoolDocument,
  SchoolDocumentListResponse,
  SchoolDocumentPreviewResponse,
  SchoolDocumentRecordRequest,
  SchoolDocumentUploadUrlRequest,
  SchoolDocumentUploadUrlResponse,
} from '@rbm/contracts';
import type { school_documents } from '../generated/prisma/client.js';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import {
  newSchoolDocumentKey,
  presignSchoolDocumentPreview,
  presignSchoolDocumentUpload,
  schoolDocumentKeyPrefix,
} from '../lib/storage.js';
import { reopenSchoolReview, schoolForUser } from './school-access.js';

const maximumDocumentBytes = 10 * 1024 * 1024;
const supportedMimeTypes = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const supportedDocumentTypes = new Set([
  'registration_certificate',
  'board_recognition',
  'address_proof',
  'signatory_id',
]);

const documentKeySuffix = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function validateUploadMetadata(input: {
  doc_type: string;
  mime_type: string;
  size_bytes: number;
}): void {
  if (!supportedDocumentTypes.has(input.doc_type)) {
    throw new ApiError(
      'UNSUPPORTED_DOC_TYPE',
      'Only registration_certificate, board_recognition, address_proof and signatory_id are supported.',
    );
  }

  const fields: { field: string; issue: string }[] = [];

  if (!supportedMimeTypes.has(input.mime_type)) {
    fields.push({ field: 'mime_type', issue: 'is not supported for this document type' });
  }

  if (input.size_bytes <= 0 || input.size_bytes > maximumDocumentBytes) {
    fields.push({ field: 'size_bytes', issue: 'must be greater than 0 and at most 10 MB' });
  }

  if (fields.length > 0) {
    throw ApiError.validation(fields);
  }
}

export function serializeSchoolDocument(document: school_documents): SchoolDocument {
  const documentType = supportedDocumentTypes.has(document.document_type)
    ? (document.document_type as SchoolDocument['document_type'])
    : 'registration_certificate';
  const mimeType = supportedMimeTypes.has(document.mime_type ?? '')
    ? (document.mime_type as SchoolDocument['mime_type'])
    : 'application/pdf';

  return {
    id: document.id,
    document_type: documentType,
    original_filename: document.original_filename ?? documentType,
    mime_type: mimeType,
    size_bytes: document.size_bytes === null ? 0 : Number(document.size_bytes),
    verification_status:
      document.verification_status === 'verified' || document.verification_status === 'rejected'
        ? document.verification_status
        : 'pending',
    is_current: document.is_current,
    uploaded_at: (document.uploaded_at ?? new Date()).toISOString(),
  };
}

export async function createSchoolDocumentUploadUrl(
  userId: string,
  input: SchoolDocumentUploadUrlRequest,
): Promise<SchoolDocumentUploadUrlResponse> {
  const school = await schoolForUser(userId);
  validateUploadMetadata(input);

  const storageKey = newSchoolDocumentKey(school.id, input.doc_type);
  const { uploadUrl, expiresIn } = await presignSchoolDocumentUpload(storageKey);

  return {
    upload_url: uploadUrl,
    storage_key: storageKey,
    expires_in: expiresIn,
  };
}

export async function registerSchoolDocument(
  userId: string,
  input: SchoolDocumentRecordRequest,
): Promise<SchoolDocument> {
  const school = await schoolForUser(userId);
  validateUploadMetadata(input);

  const prefix = schoolDocumentKeyPrefix(school.id, input.doc_type);

  if (
    !input.storage_key.startsWith(prefix) ||
    !documentKeySuffix.test(input.storage_key.slice(prefix.length))
  ) {
    throw ApiError.forbidden('This upload key was not issued to you.');
  }

  const now = new Date();
  const document = await getDb().$transaction(async (tx) => {
    await tx.school_documents.updateMany({
      where: {
        school_id: school.id,
        document_type: input.doc_type,
        is_current: true,
      },
      data: { is_current: false },
    });

    const created = await tx.school_documents.create({
      data: {
        school_id: school.id,
        document_type: input.doc_type,
        file_url: input.storage_key,
        original_filename: input.original_filename,
        mime_type: input.mime_type,
        size_bytes: BigInt(input.size_bytes),
        verification_status: 'pending',
        is_current: true,
        uploaded_at: now,
      },
    });

    await reopenSchoolReview(tx, school, 'document_uploaded', now);

    return created;
  });

  return serializeSchoolDocument(document);
}

export async function listSchoolDocuments(userId: string): Promise<SchoolDocumentListResponse> {
  const school = await schoolForUser(userId);
  const documents = await getDb().school_documents.findMany({
    where: { school_id: school.id, is_current: true },
    orderBy: { uploaded_at: 'desc' },
  });

  return { items: documents.map(serializeSchoolDocument) };
}

export async function createSchoolDocumentPreviewUrl(
  userId: string,
  role: 'school' | 'admin',
  documentId: string,
): Promise<SchoolDocumentPreviewResponse> {
  const db = getDb();
  let document: school_documents | null;

  if (role === 'admin') {
    document = await db.school_documents.findUnique({ where: { id: documentId } });
  } else {
    const school = await schoolForUser(userId);
    document = await db.school_documents.findFirst({
      where: { id: documentId, school_id: school.id, is_current: true },
    });
  }

  if (document === null) {
    throw ApiError.notFound('Document not found.');
  }

  const { previewUrl, expiresIn } = await presignSchoolDocumentPreview(document.file_url);

  return { preview_url: previewUrl, expires_in: expiresIn };
}

export async function deleteSchoolDocument(userId: string, documentId: string): Promise<void> {
  const school = await schoolForUser(userId);
  const now = new Date();

  await getDb().$transaction(async (tx) => {
    const document = await tx.school_documents.findFirst({
      where: { id: documentId, school_id: school.id, is_current: true },
    });

    if (document === null) {
      throw ApiError.notFound('Document not found.');
    }

    await tx.school_documents.update({
      where: { id: document.id },
      data: { is_current: false },
    });

    await reopenSchoolReview(tx, school, 'document_removed', now);
  });
}
