'use client';

import type { SchoolSummary } from '@rbm/contracts';

import { useOnboardingNavigationGuard } from '@/components/onboarding/save-exit';
import { SchoolProfileForm } from '@/components/school/school-profile-form';
import { schoolOnboardingPath } from '@/lib/school-onboarding';

export function LocationStep({ school }: { school: SchoolSummary }) {
  const { navigate } = useOnboardingNavigationGuard();

  return (
    <SchoolProfileForm
      school={school}
      section="location"
      submitLabel="Save and continue"
      stickyActions
      hideHeading
      onBack={() => navigate(schoolOnboardingPath('identity'))}
      onSaved={() => navigate(schoolOnboardingPath('contact'), { force: true })}
      onSaveExit={() => navigate('/school', { force: true })}
    />
  );
}
