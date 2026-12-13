'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useState } from 'react';

import { useOnboardingNavigationGuard } from '@/components/onboarding/save-exit';
import { OnboardingStepActions } from '@/components/onboarding/step-actions';
import { SchoolContactVerification } from '@/components/school/school-contact-verification';
import { SchoolProfileForm } from '@/components/school/school-profile-form';
import { Alert } from '@/components/ui/alert';
import { isSchoolContactComplete, schoolOnboardingPath } from '@/lib/school-onboarding';

export function ContactStep({ school }: { school: SchoolSummary }) {
  const { navigate } = useOnboardingNavigationGuard();
  const [dirty, setDirty] = useState(false);
  const verifiedFlow = school.onboarding_version === 2;
  const contactComplete = isSchoolContactComplete(school);

  return (
    <div className="space-y-6">
      <SchoolProfileForm
        school={school}
        section="contact"
        submitLabel="Save contact details"
        hideHeading
        onDirtyChange={setDirty}
        onSaveExit={() => navigate('/school', { force: true })}
      />

      <SchoolContactVerification school={school} />

      {verifiedFlow && !contactComplete ? (
        <Alert variant="info" title="Verification required">
          Verify both the contact phone and email to unlock the next step.
        </Alert>
      ) : null}

      <OnboardingStepActions
        previousHref={schoolOnboardingPath('location')}
        primaryLabel="Continue"
        onPrimary={() => navigate(schoolOnboardingPath('documents'))}
        primaryDisabled={dirty || !contactComplete}
        hint={
          dirty
            ? 'Save contact details before continuing.'
            : contactComplete
              ? undefined
              : verifiedFlow
                ? 'Verify both contact channels before continuing.'
                : 'Save the contact details before continuing.'
        }
      />
    </div>
  );
}
