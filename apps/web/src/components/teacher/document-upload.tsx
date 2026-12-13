'use client';

import type { TeacherDocument } from '@rbm/contracts';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Eye, FileText, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { DocumentPreviewDialog } from '@/components/ui/document-preview-dialog';
import { Label } from '@/components/ui/label';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError } from '@/lib/api-client';

interface DocumentUploadProps {
  docType: 'photo' | 'qualification_certificate' | 'resume';
  title: string;
  description: string;
  required?: boolean;
  accept: string;
  document?: TeacherDocument;
  onUploaded?: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

function uploadToStorage(
  url: string,
  file: File,
  onProgress: (percentage: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();

    request.open('PUT', url);
    request.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
        return;
      }

      reject(new Error('The file could not be uploaded to storage.'));
    };
    request.onerror = () => reject(new Error('The file could not be uploaded to storage.'));
    request.onabort = () => reject(new Error('The upload was cancelled.'));
    request.send(file);
  });
}

export function DocumentUpload({
  docType,
  title,
  description,
  required = false,
  accept,
  document,
  onUploaded,
}: DocumentUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const snackbar = useSnackbar();

  const previewMutation = useMutation({
    mutationFn: (id: string) => api.teacher.documents.preview(id),
    onSuccess: (result) => {
      setPreviewUrl(result.preview_url);
      setPreviewError(null);
    },
    onError: (previewFailure) => {
      setPreviewUrl(null);
      setPreviewError(
        previewFailure instanceof Error
          ? previewFailure.message
          : 'The preview could not be opened.',
      );
    },
  });

  function openPreview(): void {
    if (document === undefined) {
      return;
    }

    setPreviewOpen(true);
    setPreviewUrl(null);
    setPreviewError(null);
    previewMutation.mutate(document.id);
  }

  async function upload(file: File): Promise<void> {
    const replacing = document !== undefined;
    setUploading(true);
    setProgress(0);
    setError(null);

    try {
      const target = await api.teacher.documents.uploadUrl({
        doc_type: docType,
        original_filename: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      });
      await uploadToStorage(target.upload_url, file, setProgress);
      await api.teacher.documents.register({
        doc_type: docType,
        storage_key: target.storage_key,
        original_filename: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      });

      setUploadedName(file.name);
      snackbar.success(replacing ? `${title} replaced` : `${title} uploaded`, file.name);
      onUploaded?.();
    } catch (uploadError) {
      const message =
        uploadError instanceof ApiError
          ? uploadError.message
          : uploadError instanceof Error
            ? uploadError.message
            : 'The upload failed. Try again.';
      setError(message);
    } finally {
      setUploading(false);
    }
  }

  const id = `document-${docType}`;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <p className="text-sm leading-6 text-ink-secondary">{description}</p>
          </div>
          <span className="shrink-0 rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary">
            {document === undefined ? (required ? 'Required' : 'Optional') : 'Uploaded'}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <Label htmlFor={id}>{document === undefined ? 'Choose a file' : 'Replace file'}</Label>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={uploading}
          tabIndex={document === undefined ? undefined : -1}
          className="peer sr-only"
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];

            if (file !== undefined) {
              void upload(file).finally(() => {
                input.value = '';
              });
            }
          }}
        />

        {document === undefined ? (
          <label
            htmlFor={id}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-line-strong px-3 py-2 text-sm font-semibold text-primary hover:bg-subtle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Upload aria-hidden="true" className="size-4" />
            Choose a file
          </label>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-control border border-line p-3">
            <div className="flex min-w-0 gap-3">
              <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="min-w-0 space-y-1">
                <p className="break-all text-sm font-semibold text-ink">
                  {document.original_filename}
                </p>
                <p className="text-xs text-ink-muted">
                  {dateFormatter.format(new Date(document.uploaded_at))} &middot;{' '}
                  {document.verification_status}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={previewMutation.isPending}
                leadingIcon={<Eye aria-hidden="true" className="size-4" />}
                onClick={openPreview}
              >
                Preview
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
              >
                Change
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {uploading ? (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm text-ink-secondary">
                <Upload aria-hidden="true" className="size-4 animate-pulse" />
                Uploading {progress}%
              </p>
              <div
                role="progressbar"
                aria-label={`Uploading ${title}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="h-2 w-full overflow-hidden rounded-full bg-subtle"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          ) : null}
          {uploadedName !== null && !uploading ? (
            <p
              className="flex items-center gap-2 text-sm font-semibold text-success"
              aria-live="polite"
            >
              <CheckCircle2 aria-hidden="true" className="size-4" />
              {uploadedName} uploaded
            </p>
          ) : null}
        </div>
        {error !== null ? (
          <Alert variant="error" title="Upload failed">
            {error}
          </Alert>
        ) : null}
      </CardContent>

      <DocumentPreviewDialog
        open={previewOpen}
        title={`${title} preview`}
        mimeType={document?.mime_type ?? null}
        previewUrl={previewUrl}
        loading={previewMutation.isPending}
        error={previewError}
        onClose={() => setPreviewOpen(false)}
      />
    </Card>
  );
}
