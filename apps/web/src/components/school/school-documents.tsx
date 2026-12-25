'use client';

import type { SchoolDocument, SchoolSummary } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, FileText, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { DocumentPreviewDialog } from '@/components/ui/document-preview-dialog';
import { FormField } from '@/components/ui/form-field';
import { PageLoader } from '@/components/ui/page-loader';
import { useSnackbar } from '@/components/ui/snackbar';
import { Select } from '@/components/ui/select';
import { ApiError, api } from '@/lib/api-client';

type SchoolDocumentType = SchoolDocument['document_type'];

const documentTypes: { value: SchoolDocumentType; label: string }[] = [
  { value: 'registration_certificate', label: 'Registration certificate' },
  { value: 'board_recognition', label: 'Board recognition' },
  { value: 'address_proof', label: 'Address proof' },
  { value: 'signatory_id', label: 'Signatory ID' },
];

const documentTypeLabels = new Map(documentTypes.map((item) => [item.value, item.label]));

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const maxBytes = 10 * 1024 * 1024;

const dateFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

function verificationLabel(status: SchoolDocument['verification_status']): string {
  const label = status.replaceAll('_', ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function mimeForFile(file: File): string | null {
  if (allowedMimeTypes.has(file.type)) {
    return file.type;
  }

  const name = file.name.toLowerCase();

  if (name.endsWith('.pdf')) {
    return 'application/pdf';
  }

  if (name.endsWith('.png')) {
    return 'image/png';
  }

  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) {
    return 'image/jpeg';
  }

  return null;
}

function DocumentRow({
  document,
  blocked,
  onChanged,
  onChange,
}: {
  document: SchoolDocument;
  blocked: boolean;
  onChanged: () => Promise<void>;
  onChange: (docType: SchoolDocumentType) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const preview = useMutation({
    mutationFn: () => api.me.school.documents.preview(document.id),
    onSuccess: (data) => {
      setPreviewUrl(data.preview_url);
      setPreviewError(null);
    },
    onError: (error) => {
      setPreviewUrl(null);
      setPreviewError(error instanceof Error ? error.message : 'The preview could not be opened.');
    },
  });

  function openPreview(): void {
    setPreviewOpen(true);
    setPreviewUrl(null);
    setPreviewError(null);
    preview.mutate();
  }

  const remove = useMutation({
    mutationFn: () => api.me.school.documents.remove(document.id),
    onSuccess: async () => {
      setConfirming(false);
      await onChanged();
    },
  });

  return (
    <li className="space-y-4 rounded-card border border-line bg-canvas/35 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
            <FileText aria-hidden="true" className="size-[1.15rem]" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-ink">
              {documentTypeLabels.get(document.document_type) ?? document.document_type}
            </p>
            <p className="break-all text-sm text-ink-secondary">{document.original_filename}</p>
            <p className="text-xs text-ink-muted">
              {formatBytes(document.size_bytes)} &middot;{' '}
              {dateFormatter.format(new Date(document.uploaded_at))}
            </p>
          </div>
        </div>
        <span
          className={
            document.verification_status === 'verified'
              ? 'inline-flex shrink-0 whitespace-nowrap rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success'
              : document.verification_status === 'rejected'
                ? 'inline-flex shrink-0 whitespace-nowrap rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger'
                : 'inline-flex shrink-0 whitespace-nowrap rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary'
          }
        >
          {verificationLabel(document.verification_status)}
        </span>
      </div>

      {remove.isError ? (
        <Alert variant="error" title="Could not remove the document">
          {remove.error instanceof Error ? remove.error.message : 'Try again.'}
        </Alert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={preview.isPending}
          leadingIcon={<Eye aria-hidden="true" className="size-4" />}
          onClick={openPreview}
        >
          Preview
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={blocked}
          onClick={() => onChange(document.document_type)}
        >
          Change
        </Button>
        {confirming ? (
          <>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Confirm remove
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={blocked}
            leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
            onClick={() => setConfirming(true)}
          >
            Remove
          </Button>
        )}
      </div>

      <DocumentPreviewDialog
        open={previewOpen}
        title={`${documentTypeLabels.get(document.document_type) ?? document.document_type} preview`}
        mimeType={document.mime_type}
        previewUrl={previewUrl}
        loading={preview.isPending}
        error={previewError}
        onClose={() => setPreviewOpen(false)}
      />
    </li>
  );
}

export function SchoolDocuments({
  school,
  hideHeading = false,
}: {
  school: SchoolSummary;
  hideHeading?: boolean;
}) {
  const queryClient = useQueryClient();
  const [docType, setDocType] = useState<SchoolDocumentType>('registration_certificate');
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadTypeRef = useRef<SchoolDocumentType>('registration_certificate');
  const snackbar = useSnackbar();

  const blocked = school.is_active === false;
  const reopensReview = school.onboarding_version === 2 && school.approval_status === 'approved';

  const documentsQuery = useQuery({
    queryKey: ['school', 'documents'],
    queryFn: () => api.me.school.documents.list(),
  });

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['school', 'documents'] }),
      queryClient.invalidateQueries({ queryKey: ['me'] }),
    ]);
  }

  function startChange(nextType: SchoolDocumentType): void {
    uploadTypeRef.current = nextType;
    setDocType(nextType);
    setFileError(null);
    setUploadError(null);
    setSuccess(null);
    requestAnimationFrame(() => fileInput.current?.click());
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];

    if (file === undefined) {
      return;
    }

    const targetType = uploadTypeRef.current;
    setDocType(targetType);
    setFileError(null);
    setUploadError(null);
    setSuccess(null);

    const mime = mimeForFile(file);

    if (mime === null) {
      setFileError('Upload a JPEG, PNG or PDF file.');
      event.target.value = '';
      return;
    }

    if (file.size <= 0 || file.size > maxBytes) {
      setFileError('The file must be larger than 0 bytes and at most 10 MB.');
      event.target.value = '';
      return;
    }

    setUploading(true);

    try {
      const presigned = await api.me.school.documents.uploadUrl({
        doc_type: targetType,
        original_filename: file.name,
        mime_type: mime as 'image/jpeg' | 'image/png' | 'application/pdf',
        size_bytes: file.size,
      });

      const uploadResponse = await fetch(presigned.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': mime },
        body: file,
      });

      if (!uploadResponse.ok) {
        throw new Error('The file could not be uploaded to storage. Try again.');
      }

      await api.me.school.documents.record({
        doc_type: targetType,
        storage_key: presigned.storage_key,
        original_filename: file.name,
        mime_type: mime as 'image/jpeg' | 'image/png' | 'application/pdf',
        size_bytes: file.size,
      });

      setSuccess(
        reopensReview
          ? 'Document saved. Because this school was verified, the profile is back in review until an admin approves the change.'
          : 'Document saved.',
      );
      snackbar.success(
        'Document saved',
        reopensReview ? 'This change sends the school back for review.' : `${file.name} is ready.`,
      );
      await refresh();
    } catch (error) {
      setUploadError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'The document could not be saved. Try again.',
      );
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  return (
    <Card>
      {hideHeading ? null : (
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Verification documents</h2>
          <p className="text-sm text-ink-secondary">
            Optional evidence for the admin review: registration certificate, board recognition,
            address proof or signatory ID. JPEG, PNG or PDF up to 10 MB.
          </p>
        </CardHeader>
      )}
      <CardContent className="space-y-6">
        {reopensReview ? (
          <Alert variant="warning" title="Changing documents reopens review">
            This school is verified. Uploading or removing a document pauses publishing until the
            admin team approves the updated profile.
          </Alert>
        ) : null}

        {success !== null ? (
          <Alert variant="success" title="Saved">
            {success}
          </Alert>
        ) : null}

        {uploadError !== null ? (
          <Alert variant="error" title="Could not save the document">
            {uploadError}
          </Alert>
        ) : null}

        {documentsQuery.isLoading ? (
          <div className="rounded-card border border-line bg-canvas/35 p-4">
            <PageLoader label="Loading documents" />
          </div>
        ) : null}

        {documentsQuery.isError ? (
          <div className="space-y-3 rounded-card border border-line bg-canvas/35 p-4">
            <Alert variant="error" title="Could not load documents">
              Refresh the page and try again.
            </Alert>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={documentsQuery.isFetching}
              onClick={() => void documentsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {documentsQuery.isSuccess && documentsQuery.data.items.length === 0 ? (
          <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-canvas/35 px-4 py-8 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
              <FileText aria-hidden="true" className="size-5" />
            </span>
            <p className="mt-3 font-semibold text-ink">No documents uploaded</p>
            <p className="mt-1 max-w-md text-sm text-ink-secondary">
              Documents are optional, but they help the admin team verify the school.
            </p>
          </div>
        ) : null}

        {documentsQuery.isSuccess && documentsQuery.data.items.length > 0 ? (
          <ul className="space-y-3">
            {documentsQuery.data.items.map((document) => (
              <DocumentRow
                key={document.id}
                document={document}
                blocked={blocked}
                onChanged={refresh}
                onChange={startChange}
              />
            ))}
          </ul>
        ) : null}

        <section
          aria-labelledby="school-document-upload-heading"
          aria-busy={uploading}
          className="space-y-4 rounded-card border border-line bg-canvas/35 p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-text">
              <Upload aria-hidden="true" className="size-[1.15rem]" />
            </span>
            <div className="space-y-1">
              <h3 id="school-document-upload-heading" className="text-sm font-semibold text-ink">
                Add a document
              </h3>
              <p className="text-sm text-ink-secondary">
                Choose the document type and attach a clear JPEG, PNG or PDF file.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <FormField id="school-document-type" label="Document type">
              <Select
                value={docType}
                disabled={blocked || uploading}
                onChange={(event) => {
                  const nextType = event.target.value as SchoolDocumentType;
                  uploadTypeRef.current = nextType;
                  setDocType(nextType);
                  setFileError(null);
                  setUploadError(null);
                  setSuccess(null);
                }}
              >
                {documentTypes.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="school-document-file"
              label="File"
              error={fileError ?? undefined}
              hint="JPEG, PNG or PDF, up to 10 MB."
            >
              <input
                ref={fileInput}
                id="school-document-file"
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                disabled={blocked || uploading}
                className="block min-h-11 w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:rounded-control file:border-0 file:bg-subtle file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-ink"
                onChange={(event) => void handleFile(event)}
              />
            </FormField>
          </div>

          <p className="flex items-center gap-2 text-sm text-ink-secondary">
            <Upload
              aria-hidden="true"
              className={uploading ? 'size-4 animate-pulse text-primary' : 'size-4'}
            />
            {uploading
              ? 'Uploading and saving the document...'
              : 'The file uploads as soon as you choose it.'}
          </p>

          {blocked ? (
            <Alert variant="warning" title="Uploads are paused">
              A blocked school cannot add or remove documents.
            </Alert>
          ) : null}
        </section>
      </CardContent>
    </Card>
  );
}
