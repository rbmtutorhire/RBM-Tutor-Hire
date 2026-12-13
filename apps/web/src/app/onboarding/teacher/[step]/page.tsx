'use client';

import { useParams } from 'next/navigation';

import { RoleGuard } from '@/components/auth-guard';
import { RedirectTo } from '@/components/redirect-to';
import { AgreementStep } from '@/components/teacher/onboarding/agreement-step';
import { DocumentsStep } from '@/components/teacher/onboarding/documents-step';
import { LocationsStep } from '@/components/teacher/onboarding/locations-step';
import { MobileStep } from '@/components/teacher/onboarding/mobile-step';
import { PersonalStep } from '@/components/teacher/onboarding/personal-step';
import { QualificationsStep } from '@/components/teacher/onboarding/qualifications-step';
import { ReviewStep } from '@/components/teacher/onboarding/review-step';
import { SubjectsStep } from '@/components/teacher/onboarding/subjects-step';
import { TeacherOnboardingWizard } from '@/components/teacher/onboarding/wizard-shell';
import { isTeacherOnboardingStep, type TeacherOnboardingStepSlug } from '@/lib/teacher-onboarding';

function stepContent(step: TeacherOnboardingStepSlug) {
  switch (step) {
    case 'mobile':
      return <MobileStep />;
    case 'personal':
      return <PersonalStep />;
    case 'subjects':
      return <SubjectsStep />;
    case 'qualifications':
      return <QualificationsStep />;
    case 'locations':
      return <LocationsStep />;
    case 'documents':
      return <DocumentsStep />;
    case 'agreement':
      return <AgreementStep />;
    case 'review':
      return <ReviewStep />;
  }
}

export default function TeacherOnboardingStepPage() {
  const params = useParams<{ step: string }>();
  const step = params.step;

  if (!isTeacherOnboardingStep(step)) {
    return (
      <RoleGuard role="teacher">
        <RedirectTo to="/onboarding/teacher" />
      </RoleGuard>
    );
  }

  return (
    <RoleGuard role="teacher">
      <TeacherOnboardingWizard step={step}>{stepContent(step)}</TeacherOnboardingWizard>
    </RoleGuard>
  );
}
