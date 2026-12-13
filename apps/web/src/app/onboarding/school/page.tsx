'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

import { RoleGuard } from '@/components/auth-guard';
import { SchoolOnboardingShell } from '@/components/school/onboarding/wizard-shell';
import { SubmittedState } from '@/components/school/onboarding/submitted-state';
import { Alert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import {
  isSchoolOnboardingStep,
  isSchoolOnboardingSubmitted,
  schoolOnboardingPath,
  schoolOnboardingProgress,
} from '@/lib/school-onboarding';

function SchoolOnboardingEntry() {
  const router = useRouter();
  const params = useSearchParams();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const school = meQuery.data?.school;
  const requestedStep = params.get('step');

  useEffect(() => {
    if (school === undefined) {
      return;
    }

    if (school.onboarding_version === 1) {
      router.replace('/school/profile');
      return;
    }

    if (isSchoolOnboardingSubmitted(school)) {
      return;
    }

    const target = isSchoolOnboardingStep(requestedStep)
      ? requestedStep
      : schoolOnboardingProgress({ school, documentCount: 0 }).resumeStep;

    router.replace(schoolOnboardingPath(target));
  }, [requestedStep, router, school]);

  if (meQuery.isLoading) {
    return <PageLoader label="Loading school onboarding" />;
  }

  if (meQuery.isError) {
    return (
      <Alert variant="error" title="Could not load school onboarding">
        Refresh the page and try again.
      </Alert>
    );
  }

  if (school === undefined) {
    return (
      <Alert variant="error" title="School profile missing">
        Contact the admin team. Your account has no school profile row.
      </Alert>
    );
  }

  if (school.onboarding_version === 1) {
    return <PageLoader label="Opening your school profile" />;
  }

  if (isSchoolOnboardingSubmitted(school)) {
    return (
      <SchoolOnboardingShell step={null}>
        <SubmittedState school={school} />
      </SchoolOnboardingShell>
    );
  }

  return <PageLoader label="Opening your onboarding" />;
}

export default function SchoolOnboardingPage() {
  return (
    <RoleGuard role="school">
      <Suspense fallback={<PageLoader label="Opening your onboarding" />}>
        <SchoolOnboardingEntry />
      </Suspense>
    </RoleGuard>
  );
}
