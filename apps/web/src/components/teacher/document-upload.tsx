'use client';

import type { TeacherDocument } from '@rbm/contracts';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Eye, FileText, RefreshCw, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DocumentPreviewDialog } from '@/components/ui/document-preview-dialog';
import { Label } from '@/components/ui/label';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

interface DocumentUploadProps {
  docType: 'photo' | 'qualification_certificate' | 'resume';
  title: string;
  description: string;
  accept: string;
  document?: TeacherDocument;
  onUploaded?: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const verificationLabels: Record<TeacherDocument['verification_status'], string> = {
  pending: 'Pending review',
  verified: 'Verified',
  rejected: 'Rejected',
};

const verificationStyles: Record<TeacherDocument['verification_status'], string> = {
  pending: 'bg-warning-soft text-warning',
  verified: 'bg-success-soft text-success',
  rejected: 'bg-danger-soft text-danger',
};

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
  accept,
  document,
  onUploaded,
}: DocumentUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [uploadedAction, setUploadedAction] = useState<'uploaded' | 'replaced'>('uploaded');
  const [failedFile, setFailedFile] = useState<File | null>(null);
  const [pendingReplaceFile, setPendingReplaceFile] = useState<File | null>(null);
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
    if (uploading) {
      return;
    }

    const replacing = document !== undefined;
    setUploading(true);
    setProgress(0);
    setError(null);
    setFailedFile(null);
    setUploadedName(null);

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

      setUploadedAction(replacing ? 'replaced' : 'uploaded');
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
      setFailedFile(file);
      setError(message);
    } finally {
      setUploading(false);
    }
  }

  function chooseFile(file: File): void {
    if (document === undefined) {
      void upload(file);
      return;
    }

    setPendingReplaceFile(file);
  }

  const id = `document-${docType}`;
  const statusLabel =
    document === undefined ? 'Not uploaded' : verificationLabels[document.verification_status];

  return (
    <div className="space-y-3 p-4 sm:p-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <span
            className={cn(
              'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
              document === undefined
                ? 'bg-subtle text-ink-secondary'
                : verificationStyles[document.verification_status],
            )}
          >
            {statusLabel}
          </span>
        </div>
        <p className="text-sm leading-6 text-ink-secondary">{description}</p>
      </div>

      <Label htmlFor={id} className="sr-only">
        {document === undefined ? `Choose ${title.toLowerCase()} file` : `Replace ${title.toLowerCase()} file`}
      </Label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        disabled={uploading}
        tabIndex={-1}
        className="peer sr-only"
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.value = '';

          if (file !== undefined) {
            chooseFile(file);
          }
        }}
      />

      {document === undefined ? (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted">No file uploaded yet.</p>
          <label
            htmlFor={id}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-line-strong px-3 py-2 text-sm font-semibold text-primary hover:bg-subtle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-60 sm:w-auto"
          >
            <Upload aria-hidden="true" className="size-4" />
            Choose a file
          </label>
        </div>
      ) : (
        <div className="space-y-3 rounded-control border border-line p-3">
          {document.verification_status === 'rejected' ? (
            <p className="text-sm font-medium text-danger">
              This file was rejected. Upload a replacement.
            </p>
          ) : null}

          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="min-w-0 space-y-0.5">
                <p className="break-all text-sm font-semibold text-ink">
                  {document.original_filename}
                </p>
                <p className="text-xs text-ink-muted">
                  Uploaded {dateFormatter.format(new Date(document.uploaded_at))}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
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
                Replace
              </Button>
            </div>
          </div>
        </div>
      )}

      {uploading ? (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm text-ink-secondary" aria-live="polite">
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
          className="flex items-center gap-2 break-all text-sm font-semibold text-success"
          aria-live="polite"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          {uploadedName} {uploadedAction}
        </p>
      ) : null}

      {error !== null ? (
        <div className="space-y-2">
          <Alert variant="error" title="Upload failed">
            {error}
          </Alert>
          {failedFile !== null && !uploading ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leadingIcon={<RefreshCw aria-hidden="true" className="size-4" />}
              onClick={() => void upload(failedFile)}
            >
              Retry upload
            </Button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingReplaceFile !== null}
        title={`Replace ${title.toLowerCase()}?`}
        description={
          document !== undefined && pendingReplaceFile !== null
            ? `${document.original_filename} will no longer be the current file once ${pendingReplaceFile.name} is uploaded.`
            : undefined
        }
        confirmLabel="Replace document"
        loading={uploading}
        onCancel={() => setPendingReplaceFile(null)}
        onConfirm={() => {
          if (pendingReplaceFile === null || uploading) {
            return;
          }

          const file = pendingReplaceFile;
          setPendingReplaceFile(null);
          void upload(file);
        }}
      >
        <p>
          Your existing file is kept in document history. The new file becomes the current version
          only after it finishes uploading.
        </p>
      </ConfirmDialog>

      <DocumentPreviewDialog
        open={previewOpen}
        title={`${title} preview`}
        mimeType={document?.mime_type ?? null}
        previewUrl={previewUrl}
        loading={previewMutation.isPending}
        error={previewError}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
}
