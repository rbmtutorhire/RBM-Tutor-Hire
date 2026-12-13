'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { RoleGuard } from '@/components/auth-guard';
import { RedirectTo } from '@/components/redirect-to';
import { ContactStep } from '@/components/school/onboarding/contact-step';
import { DocumentsStep } from '@/components/school/onboarding/documents-step';
import { IdentityStep } from '@/components/school/onboarding/identity-step';
import { LocationStep } from '@/components/school/onboarding/location-step';
import { ReviewStep } from '@/components/school/onboarding/review-step';
import { SchoolOnboardingShell } from '@/components/school/onboarding/wizard-shell';
import { Alert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/page-loader';
import { useSnackbar } from '@/components/ui/snackbar';
import { api } from '@/lib/api-client';
import {
  isSchoolOnboardingStep,
  isSchoolOnboardingSubmitted,
  previousSchoolOnboardingStep,
  schoolOnboardingPath,
  schoolOnboardingProgress,
  schoolOnboardingStep,
  schoolOnboardingSteps,
  schoolOnboardingUnlocked,
  type SchoolOnboardingStepSlug,
} from '@/lib/school-onboarding';

function stepContent(step: SchoolOnboardingStepSlug, school: SchoolSummary) {
  switch (step) {
    case 'identity':
      return <IdentityStep school={school} />;
    case 'location':
      return <LocationStep school={school} />;
    case 'contact':
      return <ContactStep school={school} />;
    case 'documents':
      return <DocumentsStep school={school} />;
    case 'review':
      return <ReviewStep school={school} />;
  }
}

function SchoolStepGate({ step }: { step: SchoolOnboardingStepSlug }) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const warned = useRef(false);
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const school = meQuery.data?.school;
  const progress =
    school === undefined ? null : schoolOnboardingProgress({ school, documentCount: 0 });
  const unlocked = progress === null ? null : schoolOnboardingUnlocked(progress);
  const submitted = school !== undefined && isSchoolOnboardingSubmitted(school);

  useEffect(() => {
    if (school === undefined) {
      return;
    }

    if (school.onboarding_version === 1) {
      router.replace('/school/profile');
      return;
    }

    if (isSchoolOnboardingSubmitted(school)) {
      router.replace('/onboarding/school');
      return;
    }

    const current = schoolOnboardingProgress({ school, documentCount: 0 });
    const access = schoolOnboardingUnlocked(current);

    if (access[step]) {
      return;
    }

    if (!warned.current) {
      warned.current = true;
      const previous = previousSchoolOnboardingStep(step);
      const previousLabel =
        previous === null
          ? 'the earlier sections'
          : (schoolOnboardingSteps.find((item) => item.slug === previous)?.label ??
            'the earlier sections');

      snackbar.warning(
        'Step locked',
        `Complete ${previousLabel} before opening ${schoolOnboardingStep(step).label}.`,
      );
    }

    router.replace(schoolOnboardingPath(current.resumeStep));
  }, [router, school, snackbar, step]);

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

  if (school.onboarding_version === 1 || submitted || unlocked === null || !unlocked[step]) {
    return <PageLoader label="Opening your onboarding" />;
  }

  return <SchoolOnboardingShell step={step}>{stepContent(step, school)}</SchoolOnboardingShell>;
}

export default function SchoolOnboardingStepPage() {
  const params = useParams<{ step: string }>();
  const step = params.step;

  if (!isSchoolOnboardingStep(step)) {
    return (
      <RoleGuard role="school">
        <RedirectTo to="/onboarding/school" />
      </RoleGuard>
    );
  }

  return (
    <RoleGuard role="school">
      <SchoolStepGate step={step} />
    </RoleGuard>
  );
}
