'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { maskMobile } from '@/lib/routes';
import {
  previousTeacherOnboardingStep,
  teacherOnboardingPath,
  teacherOnboardingProgress,
  teacherOnboardingSteps,
} from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const previous = previousTeacherOnboardingStep('review');

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const dateOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

const requiredDocuments = [
  { type: 'photo', label: 'Photo' },
  { type: 'qualification_certificate', label: 'Qualification certificate' },
  { type: 'resume', label: 'Resume' },
] as const;

function humanize(value: string | null): string {
  if (value === null || value.length === 0) {
    return 'Not set';
  }

  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatDate(value: string | null): string {
  return value === null ? 'Not set' : dateOnlyFormatter.format(new Date(value));
}

function formatExperience(months: number): string {
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;

  if (years === 0) {
    return `${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`;
  }

  if (remainingMonths === 0) {
    return `${years} ${years === 1 ? 'year' : 'years'}`;
  }

  return `${years} ${years === 1 ? 'year' : 'years'} ${remainingMonths} ${
    remainingMonths === 1 ? 'month' : 'months'
  }`;
}

function SummaryCard({
  title,
  description,
  editHref,
  children,
}: {
  title: string;
  description?: string;
  editHref?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            {description === undefined ? null : (
              <p className="text-sm text-ink-secondary">{description}</p>
            )}
          </div>
          {editHref === undefined ? null : (
            <Link
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
              href={editHref}
            >
              Edit
            </Link>
          )}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{value}</dd>
    </div>
  );
}

export function ReviewStep() {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [submitted, setSubmitted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const documentsQuery = useQuery({
    queryKey: ['teacher', 'documents'],
    queryFn: api.teacher.documents.list,
    enabled: meQuery.data?.teacher !== undefined,
  });
  const agreementQuery = useQuery({
    queryKey: ['teacher', 'agreement'],
    queryFn: api.teacher.agreement.current,
    enabled: meQuery.data?.teacher !== undefined,
  });
  const teacher = meQuery.data?.teacher;
  const mutation = useMutation({
    mutationFn: api.teacher.complete,
    onSuccess: async () => {
      setConfirmOpen(false);
      setSubmitted(true);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: () => {
      setConfirmOpen(false);
    },
  });

  useEffect(() => {
    if (mutation.isError) {
      revealFirstError(rootRef.current);
    }
  }, [mutation.isError]);

  useOnboardingSaveExit(async () => {
    router.push('/teacher');
  });

  if (meQuery.isLoading || documentsQuery.isLoading || agreementQuery.isLoading) {
    return <PageLoader label="Loading your review" />;
  }

  if (
    meQuery.isError ||
    documentsQuery.isError ||
    agreementQuery.isError ||
    teacher === undefined ||
    documentsQuery.data === undefined ||
    agreementQuery.data === undefined
  ) {
    return (
      <Alert variant="error" title="Could not load your review">
        Refresh the page and try again.
      </Alert>
    );
  }

  const progress = teacherOnboardingProgress({
    teacher,
    mobileVerified: user?.whatsapp_verified === true,
    documents: documentsQuery.data.items,
    agreementAccepted: agreementQuery.data.accepted,
  });
  const steps = teacherOnboardingSteps.filter((step) => step.slug !== 'review');
  const incompleteSteps = steps.filter((step) => !progress.completed[step.slug]);
  const ready = incompleteSteps.length === 0;
  const locked = teacher.approval_status === 'pending' || teacher.approval_status === 'approved';
  const postSubmit = submitted || locked;
  const editable = !postSubmit;
  const canSubmit =
    ready &&
    !postSubmit &&
    teacher.approval_status !== 'pending' &&
    teacher.approval_status !== 'approved';
  const submittedAt =
    teacher.submitted_for_review_at === null
      ? null
      : dateFormatter.format(new Date(teacher.submitted_for_review_at));
  const classNameById = new Map(teacher.classes.map((item) => [item.id, item.name]));
  const subjectNameById = new Map(teacher.subjects.map((item) => [item.id, item.name]));
  const subjectsByClass = new Map<string, string[]>();

  for (const pair of teacher.class_subjects) {
    const names = subjectsByClass.get(pair.class_id) ?? [];
    const name = subjectNameById.get(pair.subject_id);

    if (name !== undefined) {
      names.push(name);
    }

    subjectsByClass.set(pair.class_id, names);
  }

  const documents = documentsQuery.data.items;
  const agreement = agreementQuery.data;
  const salary = teacher.expected_salary > 0 ? inr.format(teacher.expected_salary) : 'Not set';
  const resubmitting = teacher.approval_status === 'rejected';

  return (
    <div ref={rootRef} className="space-y-6">
      {teacher.approval_status === 'rejected' ? (
        <Alert variant="warning" title="Changes requested">
          <p>{teacher.rejection_reason ?? 'An admin asked you to correct your profile.'}</p>
          <p className="mt-1 text-sm">
            Correct the relevant steps below, then resubmit. The admin&apos;s identity is not
            shared.
          </p>
          <div id="review-corrections" className="mt-4 space-y-3">
            <p className="text-sm font-semibold text-ink">Corrections checklist</p>
            <ul className="space-y-2">
              {steps.map((step) => {
                const done = progress.completed[step.slug];

                return (
                  <li
                    key={step.slug}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 text-sm text-ink">
                      {done ? (
                        <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                      ) : (
                        <Circle aria-hidden="true" className="size-4 text-ink-muted" />
                      )}
                      {step.label}
                    </span>
                    <Link
                      className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
                      href={teacherOnboardingPath(step.slug)}
                    >
                      {done ? 'Review' : 'Fix'}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-ink-secondary">
              After updating the flagged sections, use “Resubmit for review” below.
            </p>
          </div>
        </Alert>
      ) : null}

      {teacher.approval_status === 'pending' || submitted ? (
        <Alert variant="success" title="Submitted for review">
          Your profile is pending admin approval. Reviews target 24 business hours.
          {submittedAt === null ? null : ` Submitted ${submittedAt}.`}
        </Alert>
      ) : null}

      {teacher.approval_status === 'approved' ? (
        <Alert variant="success" title="Profile approved">
          Your profile is approved. You can now receive teaching requests.
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Before you submit</h2>
          <p className="text-sm text-ink-secondary">
            {progress.completedCount} of {teacherOnboardingSteps.length} steps complete.
          </p>
        </CardHeader>
        <CardContent>
          {incompleteSteps.length > 0 ? (
            <Alert variant="warning" title="Your profile is not ready to submit">
              <p>Complete these steps first:</p>
              <ul className="mt-2 space-y-1">
                {incompleteSteps.map((step) => (
                  <li key={step.slug}>
                    <Link
                      className="font-semibold text-primary underline"
                      href={teacherOnboardingPath(step.slug)}
                    >
                      {step.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </Alert>
          ) : locked ? (
            <Alert variant="info" title="Read-only while under review">
              Your steps are locked while the admin reviews your profile. You can still change your
              mobile number.
            </Alert>
          ) : (
            <Alert variant="success" title="Everything is ready">
              Review the details below, then submit your profile for admin approval.
            </Alert>
          )}
        </CardContent>
      </Card>

      <SummaryCard
        title="Mobile"
        editHref={teacherOnboardingPath('mobile')}
        description="Changing your mobile number requires WhatsApp verification."
      >
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Number" value={maskMobile(user?.mobile ?? null)} />
          <Detail
            label="Verification"
            value={user?.whatsapp_verified === true ? 'WhatsApp verified' : 'Not verified'}
          />
        </dl>
      </SummaryCard>

      <SummaryCard
        title="Personal details"
        editHref={editable ? teacherOnboardingPath('personal') : undefined}
      >
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Full name" value={teacher.full_name} />
          <Detail label="Gender" value={humanize(teacher.gender)} />
          <Detail label="Date of birth" value={formatDate(teacher.date_of_birth)} />
          <Detail label="Marital status" value={humanize(teacher.marital_status)} />
          <Detail label="English level" value={humanize(teacher.english_level)} />
          <Detail label="Experience" value={formatExperience(teacher.experience_months)} />
          <Detail
            label="Expected salary"
            value={
              teacher.salary_type === null ? salary : `${salary} / ${humanize(teacher.salary_type)}`
            }
          />
          <Detail label="Conveyance" value={teacher.has_conveyance ? 'Yes' : 'No'} />
          <div className="sm:col-span-2">
            <Detail label="About" value={teacher.about ?? 'Not provided'} />
          </div>
        </dl>
      </SummaryCard>

      <SummaryCard
        title="Subjects and classes"
        description="These are the exact class and subject combinations you selected."
        editHref={editable ? teacherOnboardingPath('subjects') : undefined}
      >
        {subjectsByClass.size === 0 ? (
          <p className="text-sm text-ink-secondary">No subjects and classes saved yet.</p>
        ) : (
          <ul className="space-y-3 text-sm">
            {[...subjectsByClass.entries()].map(([classId, subjectNames]) => (
              <li key={classId} className="rounded-control border border-line p-3">
                <p className="font-semibold text-ink">
                  {classNameById.get(classId) ?? 'Unknown class'}
                </p>
                <p className="mt-1 text-ink-secondary">{subjectNames.join(', ')}</p>
              </li>
            ))}
          </ul>
        )}
      </SummaryCard>

      <SummaryCard
        title="Qualifications"
        editHref={editable ? teacherOnboardingPath('qualifications') : undefined}
      >
        {teacher.qualifications.length === 0 ? (
          <p className="text-sm text-ink-secondary">No qualifications saved yet.</p>
        ) : (
          <ul className="space-y-3 text-sm">
            {teacher.qualifications.map((qualification) => (
              <li key={qualification.id} className="rounded-control border border-line p-3">
                <p className="font-semibold text-ink">{qualification.name}</p>
                <p className="mt-1 text-ink-secondary">
                  {qualification.specialization} · {qualification.institute_name} ·{' '}
                  {qualification.passing_year} · {qualification.percentage}%
                </p>
              </li>
            ))}
          </ul>
        )}
      </SummaryCard>

      <SummaryCard
        title="Locations"
        editHref={editable ? teacherOnboardingPath('locations') : undefined}
      >
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="font-semibold text-ink">Home address</dt>
            <dd className="whitespace-pre-wrap text-ink-secondary">
              {teacher.address ?? 'Not set'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Home PIN</dt>
            <dd className="text-ink-secondary">{teacher.home_pincode ?? 'Not set'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-semibold text-ink">Commute districts</dt>
            <dd className="mt-2">
              {teacher.districts.length === 0 ? (
                <p className="text-ink-secondary">No districts selected yet.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {teacher.districts.map((district) => (
                    <li
                      key={district.id}
                      className="rounded-full bg-subtle px-3 py-1.5 text-sm text-ink"
                    >
                      {district.name}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        </dl>
      </SummaryCard>

      <SummaryCard
        title="Documents"
        editHref={editable ? teacherOnboardingPath('documents') : undefined}
      >
        <ul className="space-y-2 text-sm">
          {requiredDocuments.map((requirement) => {
            const document = documents.find((item) => item.document_type === requirement.type);

            return (
              <li
                key={requirement.type}
                className="flex flex-wrap items-start justify-between gap-2 rounded-control border border-line p-3"
              >
                <span className="flex items-center gap-2 font-semibold text-ink">
                  {document === undefined ? (
                    <Circle aria-hidden="true" className="size-4 text-ink-muted" />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                  )}
                  {requirement.label}
                </span>
                <span className="text-ink-secondary">
                  {document === undefined
                    ? 'Missing'
                    : `${document.original_filename} · ${humanize(document.verification_status)}`}
                </span>
              </li>
            );
          })}
        </ul>
      </SummaryCard>

      <SummaryCard
        title="Commission agreement"
        editHref={editable && !agreement.accepted ? teacherOnboardingPath('agreement') : undefined}
      >
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail
            label="Status"
            value={
              agreement.accepted
                ? `Accepted version ${agreement.terms_version}`
                : 'Not accepted yet'
            }
          />
          <Detail
            label="Commission"
            value={`${agreement.commission_rate_applicable}% · minimum ${inr.format(
              agreement.min_commission,
            )}`}
          />
        </dl>
      </SummaryCard>

      {mutation.isError ? (
        <Alert variant="error" title="Could not submit your profile">
          {mutation.error instanceof Error ? mutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      <OnboardingActions
        previous={previous}
        primaryLabel={
          postSubmit
            ? 'Go to dashboard'
            : resubmitting
              ? 'Resubmit for review'
              : 'Submit for review'
        }
        primaryLoading={mutation.isPending}
        primaryDisabled={!postSubmit && !canSubmit}
        hint={
          postSubmit ? undefined : !ready ? 'Complete every step before submitting.' : undefined
        }
        onPrimary={() => {
          if (postSubmit) {
            router.push('/teacher');
            return;
          }

          if (canSubmit && !mutation.isPending) {
            setConfirmOpen(true);
          }
        }}
      />

      <ConfirmDialog
        open={confirmOpen}
        title={resubmitting ? 'Resubmit for review?' : 'Submit profile for review?'}
        description={
          resubmitting
            ? 'Your updated profile will be sent back to the admin team.'
            : 'Your profile will be sent to the admin team for approval.'
        }
        confirmLabel={resubmitting ? 'Resubmit for review' : 'Submit for review'}
        cancelLabel="Not yet"
        loading={mutation.isPending}
        onCancel={() => {
          if (!mutation.isPending) {
            setConfirmOpen(false);
          }
        }}
        onConfirm={() => {
          if (!mutation.isPending) {
            mutation.mutate();
          }
        }}
      >
        <p>
          After submission your onboarding steps become read-only while the admin reviews your
          profile. You can still change your mobile number. Reviews target 24 business hours.
        </p>
      </ConfirmDialog>
    </div>
  );
}
