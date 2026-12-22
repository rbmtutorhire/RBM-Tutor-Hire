'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { DocumentUpload } from '@/components/teacher/document-upload';
import { Alert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import {
  nextTeacherOnboardingStep,
  previousTeacherOnboardingStep,
  teacherOnboardingPath,
} from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const next = nextTeacherOnboardingStep('documents');
const previous = previousTeacherOnboardingStep('documents');

const requirements = [
  { type: 'photo', label: 'Photo' },
  { type: 'qualification_certificate', label: 'Qualification certificate' },
  { type: 'resume', label: 'Resume' },
] as const;

function hasRequiredDocuments(items: { document_type: string }[]): boolean {
  const types = new Set(items.map((document) => document.document_type));

  return requirements.every((requirement) => types.has(requirement.type));
}

export function DocumentsStep() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [validationError, setValidationError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const documentsQuery = useQuery({
    queryKey: ['teacher', 'documents'],
    queryFn: api.teacher.documents.list,
  });

  useOnboardingSaveExit(async () => {
    const items = documentsQuery.data?.items;

    if (items === undefined || !hasRequiredDocuments(items)) {
      setValidationError(
        'Upload a photo, a qualification certificate and a resume before saving and exiting.',
      );
      revealFirstError(rootRef.current);
      return;
    }

    setValidationError(null);
    router.push('/teacher');
  });

  async function refreshDocuments(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['teacher', 'documents'] });
  }

  if (documentsQuery.isLoading) {
    return <PageLoader label="Loading your documents" />;
  }

  if (documentsQuery.isError || documentsQuery.data === undefined) {
    return (
      <Alert variant="error" title="Could not load your documents">
        Refresh the page and try again.
      </Alert>
    );
  }

  const documents = documentsQuery.data.items;
  const ready = hasRequiredDocuments(documents);

  return (
    <div ref={rootRef} className="space-y-6">
      <Alert
        variant={ready ? 'success' : 'info'}
        title={ready ? 'All required documents uploaded' : 'Required for submission'}
      >
        {ready
          ? 'You can continue. Replacing a document makes the new file current.'
          : 'Upload a photo, a qualification certificate and a resume to continue.'}
      </Alert>

      {validationError !== null ? (
        <Alert variant="error" title="Could not save and exit">
          {validationError}
        </Alert>
      ) : null}

      {/*
        Commented out per request: the submission checklist and the current documents list.
        The upload cards below now show the current file with Preview and Change.

      {previewError !== null ? (
        <Alert variant="error" title="Preview failed">
          {previewError}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Submission checklist</h2>
          <p className="text-sm text-ink-secondary">
            All three documents are required before you can submit for review.
          </p>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {requirements.map((requirement) => {
              const document = documents.find((item) => item.document_type === requirement.type);
              const uploaded = document !== undefined;

              return (
                <li
                  key={requirement.type}
                  className="flex items-start gap-3 rounded-control border border-line px-3 py-3"
                >
                  {uploaded ? (
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 text-success" />
                  ) : (
                    <Circle aria-hidden="true" className="mt-0.5 size-5 text-ink-muted" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{requirement.label}</p>
                    <p className="truncate text-xs text-ink-secondary">
                      {uploaded ? `Uploaded: ${document.original_filename}` : 'Not uploaded yet'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Current documents</h2>
          <p className="text-sm text-ink-secondary">
            Only the current version of each document is shown.
          </p>
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <p className="text-sm text-ink-secondary">No documents uploaded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {documents.map((document) => (
                <li
                  key={document.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-ink">
                      {documentLabels[document.document_type] ?? document.document_type}
                    </p>
                    <p className="break-words text-xs text-ink-secondary">
                      {document.original_filename} · {document.verification_status} ·{' '}
                      {dateFormatter.format(new Date(document.uploaded_at))}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leadingIcon={<ExternalLink aria-hidden="true" className="size-4" />}
                    loading={previewMutation.isPending && previewMutation.variables === document.id}
                    onClick={() => {
                      setPreviewError(null);
                      previewMutation.mutate(document.id);
                    }}
                  >
                    Preview
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      */}

      <div className="grid gap-6 lg:grid-cols-2">
        <DocumentUpload
          docType="photo"
          title="Photo"
          description="A clear portrait photo. JPEG or PNG up to 5 MB."
          required
          accept="image/jpeg,image/png"
          document={documents.find((item) => item.document_type === 'photo')}
          onUploaded={() => void refreshDocuments()}
        />
        <DocumentUpload
          docType="qualification_certificate"
          title="Qualification certificate"
          description="Proof of your highest qualification. PDF, JPEG or PNG up to 10 MB."
          required
          accept=".pdf,image/jpeg,image/png"
          document={documents.find((item) => item.document_type === 'qualification_certificate')}
          onUploaded={() => void refreshDocuments()}
        />
        <DocumentUpload
          docType="resume"
          title="Resume"
          description="Your latest resume as a PDF up to 10 MB."
          required
          accept="application/pdf"
          document={documents.find((item) => item.document_type === 'resume')}
          onUploaded={() => void refreshDocuments()}
        />
      </div>

      <OnboardingActions
        previous={previous}
        primaryLabel="Continue"
        primaryDisabled={!ready}
        hint={ready ? undefined : 'Upload all three required documents to continue.'}
        onPrimary={() => {
          if (next !== null) {
            router.push(teacherOnboardingPath(next));
          } else {
            router.push('/teacher');
          }
        }}
      />
    </div>
  );
}
