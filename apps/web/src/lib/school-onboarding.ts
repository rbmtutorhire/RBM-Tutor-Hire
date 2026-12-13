import type { SchoolSummary } from '@rbm/contracts';

export const schoolOnboardingSteps = [
  {
    slug: 'identity',
    label: 'Identity',
    title: 'School identity',
    description: 'Confirm the legal school name, type, board and optional public details.',
  },
  {
    slug: 'location',
    label: 'Location',
    title: 'School location',
    description: 'Add the school address and choose the district from the state-first list.',
  },
  {
    slug: 'contact',
    label: 'Authorized contact',
    title: 'Authorized contact',
    description: 'Save the contact person, then verify the contact phone and email.',
  },
  {
    slug: 'documents',
    label: 'Documents',
    title: 'Verification documents',
    description: 'Optional evidence the admin team can use during verification.',
    optional: true,
  },
  {
    slug: 'review',
    label: 'Review and submit',
    title: 'Review and submit',
    description: 'Check every section and send the school for admin verification.',
  },
] as const;

export type SchoolOnboardingStep = (typeof schoolOnboardingSteps)[number];
export type SchoolOnboardingStepSlug = SchoolOnboardingStep['slug'];

const stepSlugs = new Set<string>(schoolOnboardingSteps.map((step) => step.slug));

export function isSchoolOnboardingStep(value: string | null): value is SchoolOnboardingStepSlug {
  return value !== null && stepSlugs.has(value);
}

export function schoolOnboardingStep(slug: SchoolOnboardingStepSlug): SchoolOnboardingStep {
  const step = schoolOnboardingSteps.find((item) => item.slug === slug);

  if (step === undefined) {
    throw new Error(`Unknown school onboarding step: ${slug}`);
  }

  return step;
}

export function nextSchoolOnboardingStep(
  slug: SchoolOnboardingStepSlug,
): SchoolOnboardingStepSlug | null {
  const index = schoolOnboardingSteps.findIndex((step) => step.slug === slug);

  return schoolOnboardingSteps[index + 1]?.slug ?? null;
}

export function previousSchoolOnboardingStep(
  slug: SchoolOnboardingStepSlug,
): SchoolOnboardingStepSlug | null {
  const index = schoolOnboardingSteps.findIndex((step) => step.slug === slug);

  return index <= 0 ? null : (schoolOnboardingSteps[index - 1]?.slug ?? null);
}

export function schoolOnboardingPath(slug: SchoolOnboardingStepSlug): string {
  return `/onboarding/school/${slug}`;
}

export function isSchoolOnboardingSubmitted(school: SchoolSummary): boolean {
  return school.approval_status !== 'draft' || school.submitted_at !== null;
}

export function isSchoolIdentityComplete(school: SchoolSummary): boolean {
  return (
    school.name.trim().length > 0 && school.school_type_id !== null && school.board_id !== null
  );
}

export function isSchoolLocationComplete(school: SchoolSummary): boolean {
  return (school.address ?? '').trim().length > 0;
}

export function isSchoolContactComplete(school: SchoolSummary): boolean {
  const saved =
    (school.contact_person ?? '').trim().length > 0 &&
    (school.phone ?? '').trim().length > 0 &&
    (school.email ?? '').trim().length > 0;

  if (school.onboarding_version !== 2) {
    return saved;
  }

  return saved && school.contact_phone_verified && school.contact_email_verified;
}

const requiredStepSlugs = ['identity', 'location', 'contact'] as const;

export interface SchoolOnboardingProgress {
  completed: Record<SchoolOnboardingStepSlug, boolean>;
  completedCount: number;
  requiredCompletedCount: number;
  requiredCount: number;
  resumeStep: SchoolOnboardingStepSlug;
  allComplete: boolean;
}

export function schoolOnboardingProgress(input: {
  school: SchoolSummary;
  documentCount: number;
}): SchoolOnboardingProgress {
  const { school } = input;
  const completed: Record<SchoolOnboardingStepSlug, boolean> = {
    identity: isSchoolIdentityComplete(school),
    location: isSchoolLocationComplete(school),
    contact: isSchoolContactComplete(school),
    documents: input.documentCount > 0,
    review: isSchoolOnboardingSubmitted(school),
  };
  const resumeStep =
    schoolOnboardingSteps.find(
      (step) =>
        requiredStepSlugs.includes(step.slug as (typeof requiredStepSlugs)[number]) &&
        !completed[step.slug],
    )?.slug ?? 'review';

  return {
    completed,
    completedCount: schoolOnboardingSteps.filter((step) => completed[step.slug]).length,
    requiredCompletedCount: requiredStepSlugs.filter((slug) => completed[slug]).length,
    requiredCount: requiredStepSlugs.length,
    resumeStep,
    allComplete: requiredStepSlugs.every((slug) => completed[slug]),
  };
}

export function schoolOnboardingUnlocked(
  progress: SchoolOnboardingProgress,
): Record<SchoolOnboardingStepSlug, boolean> {
  return {
    identity: true,
    location: progress.completed.identity,
    contact: progress.completed.identity && progress.completed.location,
    documents:
      progress.completed.identity && progress.completed.location && progress.completed.contact,
    review:
      progress.completed.identity && progress.completed.location && progress.completed.contact,
  };
}
