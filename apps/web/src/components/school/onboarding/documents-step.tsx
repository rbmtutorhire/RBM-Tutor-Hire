'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';

import {
  useOnboardingNavigationGuard,
  useOnboardingSaveExit,
} from '@/components/onboarding/save-exit';
import { OnboardingStepActions } from '@/components/onboarding/step-actions';
import { SchoolDocuments } from '@/components/school/school-documents';
import { api } from '@/lib/api-client';
import { schoolOnboardingPath } from '@/lib/school-onboarding';

export function DocumentsStep({ school }: { school: SchoolSummary }) {
  const { navigate } = useOnboardingNavigationGuard();
  const documentsQuery = useQuery({
    queryKey: ['school', 'documents'],
    queryFn: () => api.me.school.documents.list(),
  });
  const documentCount = documentsQuery.data?.items.length ?? 0;

  useOnboardingSaveExit(async () => {
    navigate('/school', { force: true });
  });

  return (
    <div className="space-y-6">
      <SchoolDocuments school={school} hideHeading />

      <OnboardingStepActions
        previousHref={schoolOnboardingPath('contact')}
        primaryLabel={documentCount > 0 ? 'Continue' : 'Skip for now'}
        onPrimary={() => navigate(schoolOnboardingPath('review'))}
        hint="Documents are optional and can be added later."
      />
    </div>
  );
}
