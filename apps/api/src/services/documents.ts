import type {
  TeacherDocument,
  TeacherDocumentListResponse,
  TeacherDocumentPreviewResponse,
  TeacherDocumentRegisterRequest,
  TeacherDocumentUploadUrlRequest,
  TeacherDocumentUploadUrlResponse,
} from '@rbm/contracts';
import type { teacher_documents } from '../generated/prisma/client.js';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import {
  newTeacherDocumentKey,
  presignTeacherDocumentPreview,
  presignTeacherDocumentUpload,
  teacherDocumentKeyPrefix,
} from '../lib/storage.js';
import { assertTeacherWritable } from './teacher.js';

type DocumentRule = {
  mimeTypes: Set<string>;
  maxBytes: number;
};

const documentRules = new Map<string, DocumentRule>([
  [
    'photo',
    {
      mimeTypes: new Set(['image/jpeg', 'image/png']),
      maxBytes: 5 * 1024 * 1024,
    },
  ],
  [
    'resume',
    {
      mimeTypes: new Set(['application/pdf']),
      maxBytes: 10 * 1024 * 1024,
    },
  ],
  [
    'qualification_certificate',
    {
      mimeTypes: new Set(['application/pdf', 'image/jpeg', 'image/png']),
      maxBytes: 10 * 1024 * 1024,
    },
  ],
]);

const documentKeySuffix = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function documentRule(docType: string): DocumentRule {
  const rule = documentRules.get(docType);

  if (rule === undefined) {
    throw new ApiError(
      'UNSUPPORTED_DOC_TYPE',
      'Only photo, qualification_certificate and resume are supported.',
    );
  }

  return rule;
}

function validateUploadMetadata(docType: string, mimeType: string, sizeBytes: number): void {
  const rule = documentRule(docType);

  if (!rule.mimeTypes.has(mimeType)) {
    throw ApiError.validation([
      { field: 'mime_type', issue: 'is not supported for this document type' },
    ]);
  }

  if (sizeBytes > rule.maxBytes) {
    throw ApiError.validation([
      {
        field: 'size_bytes',
        issue: `must not exceed ${Math.floor(rule.maxBytes / (1024 * 1024))} MB`,
      },
    ]);
  }
}

export function serializeTeacherDocument(document: teacher_documents): TeacherDocument {
  return {
    id: document.id,
    document_type: document.document_type ?? 'unknown',
    original_filename: document.original_filename ?? document.document_type ?? 'Document',
    mime_type: document.mime_type ?? 'application/octet-stream',
    size_bytes: document.size_bytes === null ? 0 : Number(document.size_bytes),
    verification_status:
      document.verification_status === 'verified' || document.verification_status === 'rejected'
        ? document.verification_status
        : 'pending',
    is_current: document.is_current,
    uploaded_at: (document.uploaded_at ?? new Date()).toISOString(),
  };
}

export async function createTeacherDocumentUploadUrl(
  userId: string,
  input: TeacherDocumentUploadUrlRequest,
): Promise<TeacherDocumentUploadUrlResponse> {
  const teacher = await assertTeacherWritable(userId);
  validateUploadMetadata(input.doc_type, input.mime_type, input.size_bytes);

  const storageKey = newTeacherDocumentKey(teacher.id, input.doc_type);
  const { uploadUrl, expiresIn } = await presignTeacherDocumentUpload(storageKey);

  return {
    upload_url: uploadUrl,
    storage_key: storageKey,
    expires_in: expiresIn,
  };
}

export async function registerTeacherDocument(
  userId: string,
  input: TeacherDocumentRegisterRequest,
): Promise<TeacherDocument> {
  const teacher = await assertTeacherWritable(userId);
  validateUploadMetadata(input.doc_type, input.mime_type, input.size_bytes);

  const prefix = teacherDocumentKeyPrefix(teacher.id, input.doc_type);

  if (
    !input.storage_key.startsWith(prefix) ||
    !documentKeySuffix.test(input.storage_key.slice(prefix.length))
  ) {
    throw ApiError.forbidden('This upload key was not issued to you.');
  }

  const now = new Date();
  const document = await getDb().$transaction(async (tx) => {
    await tx.teacher_documents.updateMany({
      where: {
        teacher_id: teacher.id,
        document_type: input.doc_type,
        is_current: true,
      },
      data: { is_current: false },
    });

    const created = await tx.teacher_documents.create({
      data: {
        teacher_id: teacher.id,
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

    await tx.teachers.update({
      where: { id: teacher.id },
      data: {
        current_step: Math.max(teacher.current_step ?? 1, 6),
        updated_at: now,
      },
    });

    await tx.onboarding_events.create({
      data: {
        user_id: userId,
        role: 'teacher',
        teacher_id: teacher.id,
        event_name: 'document_uploaded',
        step: 'documents',
        properties: { doc_type: input.doc_type },
        created_at: now,
      },
    });

    return created;
  });

  return serializeTeacherDocument(document);
}

export async function listTeacherDocuments(userId: string): Promise<TeacherDocumentListResponse> {
  const teacher = await assertTeacherWritable(userId);
  const documents = await getDb().teacher_documents.findMany({
    where: { teacher_id: teacher.id, is_current: true },
    orderBy: { uploaded_at: 'desc' },
  });

  return { items: documents.map(serializeTeacherDocument) };
}

export async function createTeacherDocumentPreviewUrl(
  userId: string,
  documentId: string,
): Promise<TeacherDocumentPreviewResponse> {
  const teacher = await assertTeacherWritable(userId);
  const document = await getDb().teacher_documents.findFirst({
    where: {
      id: documentId,
      teacher_id: teacher.id,
      is_current: true,
    },
  });

  if (document === null) {
    throw ApiError.notFound('Document not found.');
  }

  const { previewUrl, expiresIn } = await presignTeacherDocumentPreview(document.file_url);

  return { preview_url: previewUrl, expires_in: expiresIn };
}

export async function createAdminDocumentPreviewUrl(
  teacherId: string,
  documentId: string,
): Promise<TeacherDocumentPreviewResponse> {
  const document = await getDb().teacher_documents.findFirst({
    where: { id: documentId, teacher_id: teacherId },
  });

  if (document === null) {
    throw ApiError.notFound('Document not found.');
  }

  const { previewUrl, expiresIn } = await presignTeacherDocumentPreview(document.file_url);

  return { preview_url: previewUrl, expires_in: expiresIn };
}
