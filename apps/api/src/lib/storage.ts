import { randomUUID } from 'node:crypto';

import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { config } from '../config.js';

const uploadUrlTtlSeconds = 900;
const previewUrlTtlSeconds = 300;

let client: S3Client | undefined;

function bucket(): string {
  if (config.S3_BUCKET === undefined) {
    throw new Error('S3_BUCKET is required for document uploads.');
  }

  return config.S3_BUCKET;
}

function s3(): S3Client {
  if (client !== undefined) {
    return client;
  }

  if (config.S3_ACCESS_KEY_ID === undefined || config.S3_SECRET_ACCESS_KEY === undefined) {
    throw new Error('S3 credentials are required for document uploads.');
  }

  client = new S3Client({
    region: config.S3_REGION,
    endpoint: config.S3_ENDPOINT,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: config.S3_ACCESS_KEY_ID,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY,
    },
  });

  return client;
}

export async function putObject(
  key: string,
  body: Uint8Array,
  contentType: string | null,
): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ...(contentType === null ? {} : { ContentType: contentType }),
    }),
  );
}

export function newTeacherDocumentKey(teacherId: string, docType: string): string {
  return `teachers/${teacherId}/${docType}/${randomUUID()}`;
}

export function teacherDocumentKeyPrefix(teacherId: string, docType: string): string {
  return `teachers/${teacherId}/${docType}/`;
}

export function newSchoolDocumentKey(schoolId: string, docType: string): string {
  return `schools/${schoolId}/${docType}/${randomUUID()}`;
}

export function schoolDocumentKeyPrefix(schoolId: string, docType: string): string {
  return `schools/${schoolId}/${docType}/`;
}

export async function presignTeacherDocumentUpload(key: string): Promise<{
  uploadUrl: string;
  expiresIn: number;
}> {
  const uploadUrl = await getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
    }),
    { expiresIn: uploadUrlTtlSeconds },
  );

  return { uploadUrl, expiresIn: uploadUrlTtlSeconds };
}

export async function presignObjectPreview(key: string): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
    }),
    { expiresIn: previewUrlTtlSeconds },
  );
}

export async function presignTeacherDocumentPreview(key: string): Promise<{
  previewUrl: string;
  expiresIn: number;
}> {
  const previewUrl = await getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
    }),
    { expiresIn: previewUrlTtlSeconds },
  );

  return { previewUrl, expiresIn: previewUrlTtlSeconds };
}

export const presignSchoolDocumentUpload = presignTeacherDocumentUpload;
export const presignSchoolDocumentPreview = presignTeacherDocumentPreview;
