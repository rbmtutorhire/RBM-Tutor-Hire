import type { MeResponse, OnboardingStep, TeacherDocument } from '@rbm/contracts';

export const teacherOnboardingSteps = [
  {
    slug: 'mobile',
    label: 'Mobile',
    title: 'Verify your mobile',
    description: 'Confirm the WhatsApp number on your account before you continue.',
  },
  {
    slug: 'personal',
    label: 'Personal details',
    title: 'Personal details',
    description: 'Tell schools who you are and what kind of teaching role you want.',
  },
  {
    slug: 'subjects',
    label: 'Subjects and classes',
    title: 'Subjects and classes',
    description: 'Choose the subjects and classes you can teach.',
  },
  {
    slug: 'qualifications',
    label: 'Qualifications',
    title: 'Qualifications',
    description: 'Select at least one qualification that supports your teaching profile.',
  },
  {
    slug: 'locations',
    label: 'Locations',
    title: 'Commute districts',
    description: 'Choose the districts you can travel to for teaching assignments.',
  },
  {
    slug: 'documents',
    label: 'Documents',
    title: 'Documents',
    description: 'Upload your photo, qualification certificate and resume.',
  },
  {
    slug: 'agreement',
    label: 'Agreement',
    title: 'Commission agreement',
    description: 'Read and accept the commission terms before submitting your profile.',
  },
  {
    slug: 'review',
    label: 'Review',
    title: 'Review and submit',
    description: 'Check your profile and submit it for admin review.',
  },
] as const;

export type TeacherOnboardingStep = (typeof teacherOnboardingSteps)[number];
export type TeacherOnboardingStepSlug = TeacherOnboardingStep['slug'];

export const teacherOnboardingEventStep: Record<TeacherOnboardingStepSlug, OnboardingStep> = {
  mobile: 'mobile_verification',
  personal: 'personal_details',
  subjects: 'subjects_classes',
  qualifications: 'qualifications',
  locations: 'locations',
  documents: 'documents',
  agreement: 'agreement',
  review: 'review',
};

const stepSlugs = new Set<string>(teacherOnboardingSteps.map((step) => step.slug));

export function isTeacherOnboardingStep(value: string): value is TeacherOnboardingStepSlug {
  return stepSlugs.has(value);
}

export function teacherOnboardingStep(slug: TeacherOnboardingStepSlug): TeacherOnboardingStep {
  const step = teacherOnboardingSteps.find((item) => item.slug === slug);

  if (step === undefined) {
    throw new Error(`Unknown teacher onboarding step: ${slug}`);
  }

  return step;
}

export function nextTeacherOnboardingStep(
  slug: TeacherOnboardingStepSlug,
): TeacherOnboardingStepSlug | null {
  const index = teacherOnboardingSteps.findIndex((step) => step.slug === slug);

  return teacherOnboardingSteps[index + 1]?.slug ?? null;
}

export function previousTeacherOnboardingStep(
  slug: TeacherOnboardingStepSlug,
): TeacherOnboardingStepSlug | null {
  const index = teacherOnboardingSteps.findIndex((step) => step.slug === slug);

  return index <= 0 ? null : (teacherOnboardingSteps[index - 1]?.slug ?? null);
}

export function teacherOnboardingPath(slug: TeacherOnboardingStepSlug): string {
  return `/onboarding/teacher/${slug}`;
}

type Teacher = NonNullable<MeResponse['teacher']>;

export interface TeacherOnboardingProgress {
  completed: Record<TeacherOnboardingStepSlug, boolean>;
  completedCount: number;
  resumeStep: TeacherOnboardingStepSlug;
  allComplete: boolean;
}

export function teacherOnboardingProgress(input: {
  teacher: Teacher;
  mobileVerified: boolean;
  documents: TeacherDocument[];
  agreementAccepted: boolean;
}): TeacherOnboardingProgress {
  const documentTypes = new Set(input.documents.map((document) => document.document_type));
  const teacher = input.teacher;

  const completed: Record<TeacherOnboardingStepSlug, boolean> = {
    mobile: input.mobileVerified,
    personal:
      teacher.full_name.length > 0 &&
      teacher.gender !== null &&
      teacher.date_of_birth !== null &&
      teacher.marital_status !== null &&
      teacher.english_level !== null &&
      teacher.experience_months >= 0 &&
      teacher.expected_salary > 0 &&
      teacher.salary_type !== null,
    subjects: teacher.class_subjects.length > 0,
    qualifications: teacher.qualifications.length > 0,
    locations: teacher.districts.length > 0,
    documents:
      documentTypes.has('photo') &&
      documentTypes.has('qualification_certificate') &&
      documentTypes.has('resume'),
    agreement: input.agreementAccepted,
    review:
      teacher.submitted_for_review_at !== null ||
      teacher.approval_status === 'pending' ||
      teacher.approval_status === 'approved' ||
      teacher.approval_status === 'rejected',
  };

  const resumeStep = teacherOnboardingSteps.find((step) => !completed[step.slug])?.slug ?? 'review';

  return {
    completed,
    completedCount: teacherOnboardingSteps.filter((step) => completed[step.slug]).length,
    resumeStep,
    allComplete: teacherOnboardingSteps.every((step) => completed[step.slug]),
  };
}
