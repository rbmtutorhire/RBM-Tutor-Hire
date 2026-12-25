'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { DocumentUpload } from '@/components/teacher/document-upload';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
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

      <Card>
        <div className="space-y-1 border-b border-line p-4 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Required documents</h2>
          <p className="text-sm leading-6 text-ink-secondary">
            Only the current file for each document is shown. Preview a file before replacing it.
          </p>
        </div>

        <ul className="divide-y divide-line">
          <li>
            <DocumentUpload
              docType="photo"
              title="Photo"
              description="A clear portrait photo. JPEG or PNG up to 5 MB."
              accept="image/jpeg,image/png"
              document={documents.find((item) => item.document_type === 'photo')}
              onUploaded={() => void refreshDocuments()}
            />
          </li>
          <li>
            <DocumentUpload
              docType="qualification_certificate"
              title="Qualification certificate"
              description="Proof of your highest qualification. PDF, JPEG or PNG up to 10 MB."
              accept=".pdf,image/jpeg,image/png"
              document={documents.find(
                (item) => item.document_type === 'qualification_certificate',
              )}
              onUploaded={() => void refreshDocuments()}
            />
          </li>
          <li>
            <DocumentUpload
              docType="resume"
              title="Resume"
              description="Your latest resume as a PDF up to 10 MB."
              accept="application/pdf"
              document={documents.find((item) => item.document_type === 'resume')}
              onUploaded={() => void refreshDocuments()}
            />
          </li>
        </ul>
      </Card>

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
