'use client';

import type { SchoolSummary } from '@rbm/contracts';

import { useOnboardingNavigationGuard } from '@/components/onboarding/save-exit';
import { SchoolProfileForm } from '@/components/school/school-profile-form';
import { schoolOnboardingPath } from '@/lib/school-onboarding';

export function IdentityStep({ school }: { school: SchoolSummary }) {
  const { navigate } = useOnboardingNavigationGuard();

  return (
    <SchoolProfileForm
      school={school}
      section="identity"
      submitLabel="Save and continue"
      stickyActions
      hideHeading
      onSaved={() => navigate(schoolOnboardingPath('location'), { force: true })}
      onSaveExit={() => navigate('/school', { force: true })}
    />
  );
}
