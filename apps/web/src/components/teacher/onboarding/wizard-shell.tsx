'use client';

import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, Circle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import {
  teacherOnboardingEventStep,
  teacherOnboardingPath,
  teacherOnboardingProgress,
  teacherOnboardingStep,
  teacherOnboardingSteps,
  type TeacherOnboardingStepSlug,
} from '@/lib/teacher-onboarding';

import {
  OnboardingSaveExitProvider,
  useOnboardingSaveExit,
  useOnboardingSaveExitControls,
} from './onboarding-save-exit';

function OnboardingHeader() {
  const { logout } = useAuth();
  const router = useRouter();
  const { hasHandler, saveExit, saving } = useOnboardingSaveExitControls();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut(): Promise<void> {
    setSigningOut(true);

    try {
      await logout();
      router.replace('/auth/login');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[45rem] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
        <Logo href="/onboarding/teacher" className="shrink-0" />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="px-2 sm:px-3"
            loading={saving}
            disabled={!hasHandler}
            onClick={() => void saveExit()}
          >
            Save &amp; exit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="px-2 sm:px-3"
            loading={signingOut}
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}

function LockedStatus({ status }: { status: 'pending' | 'approved' }) {
  const router = useRouter();
  useOnboardingSaveExit(async () => {
    router.push('/teacher');
  });

  const pending = status === 'pending';

  return (
    <Alert variant={pending ? 'info' : 'success'} title={pending ? 'Profile under review' : 'Profile approved'}>
      <p>
        {pending
          ? 'Editing is locked while an admin reviews your profile. You can still review your details or change your mobile number.'
          : 'Your profile is verified, so editing is locked. You can still review your details or change your mobile number.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
          href={teacherOnboardingPath('review')}
        >
          Review profile
        </Link>
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
          href={teacherOnboardingPath('mobile')}
        >
          Change mobile
        </Link>
      </div>
    </Alert>
  );
}

export function TeacherOnboardingWizard({
  step,
  children,
}: {
  step: TeacherOnboardingStepSlug;
  children: ReactNode;
}) {
  const { user } = useAuth();
  const meta = teacherOnboardingStep(step);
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
  const eventStep = teacherOnboardingEventStep[step];
  const recordedStart = useRef(false);
  const recordedView = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (teacher === undefined) {
      return;
    }

    if (!recordedStart.current) {
      recordedStart.current = true;
      void api.teacher.onboarding
        .recordEvent({ event_name: 'onboarding_started', step: eventStep })
        .catch(() => undefined);
    }

    if (recordedView.current === step) {
      return;
    }

    recordedView.current = step;
    void api.teacher.onboarding
      .recordEvent({ event_name: 'step_viewed', step: eventStep })
      .catch(() => undefined);
  }, [eventStep, step, teacher]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  if (meQuery.isLoading) {
    return <PageLoader label="Loading your onboarding" />;
  }

  if (meQuery.isError) {
    return (
      <Alert variant="error" title="Could not load your onboarding">
        Refresh the page and try again.
      </Alert>
    );
  }

  if (teacher === undefined) {
    return (
      <Alert variant="error" title="Teacher profile not found">
        Sign out and contact support if this continues.
      </Alert>
    );
  }

  const progress = teacherOnboardingProgress({
    teacher,
    mobileVerified: user?.whatsapp_verified === true,
    documents: documentsQuery.data?.items ?? [],
    agreementAccepted: agreementQuery.data?.accepted === true,
  });
  const currentIndex = teacherOnboardingSteps.findIndex(
    (item) => item.slug === progress.resumeStep,
  );
  const stepIndex = teacherOnboardingSteps.findIndex((item) => item.slug === step);
  const furthestIndex = Math.max(currentIndex, stepIndex);
  const lockedStatus =
    teacher.approval_status === 'pending' || teacher.approval_status === 'approved'
      ? teacher.approval_status
      : null;
  const lockedStep = lockedStatus !== null && step !== 'mobile' && step !== 'review';

  return (
    <OnboardingSaveExitProvider>
      <div className="teacher-onboarding min-h-dvh bg-canvas">
        <OnboardingHeader />

        <main className="mx-auto w-full max-w-[45rem] px-4 pb-44 pt-5 sm:px-6 sm:pb-12 sm:pt-8">
          <div className="space-y-5">
            <header className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
                Teacher onboarding
              </p>
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="break-words font-serif text-3xl font-semibold leading-tight text-primary focus:outline-none sm:text-4xl"
              >
                {meta.title}
              </h1>
              <p className="max-w-2xl text-base leading-7 text-ink-secondary">{meta.description}</p>
            </header>

            {lockedStep && lockedStatus !== null ? (
              <LockedStatus status={lockedStatus} />
            ) : teacher.approval_status === 'rejected' ? (
              <Alert variant="warning" title="Changes requested">
                <p>{teacher.rejection_reason ?? 'An admin asked you to correct your profile.'}</p>
                <p className="mt-1 text-sm">
                  Correct the relevant steps and resubmit. The admin&apos;s identity is not shared.
                </p>
                <p className="mt-3">
                  <Link
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
                    href={`${teacherOnboardingPath('review')}#review-corrections`}
                  >
                    Review corrections and resubmit
                  </Link>
                </p>
              </Alert>
            ) : null}

            <section
              aria-labelledby="onboarding-progress-heading"
              className="rounded-control border border-line bg-surface px-4 py-3 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h2 id="onboarding-progress-heading" className="text-sm font-semibold text-ink">
                  Step {stepIndex + 1} of {teacherOnboardingSteps.length}
                  <span className="font-normal text-ink-secondary">
                    {' '}
                    &middot; {progress.completedCount} complete
                  </span>
                </h2>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary"
                  aria-controls="onboarding-step-list"
                  aria-expanded={showSteps}
                  onClick={() => setShowSteps((current) => !current)}
                >
                  {showSteps ? 'Hide steps' : 'View all steps'}
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-4 transition-transform ${showSteps ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>

              <div
                className="mt-1 grid grid-cols-8 gap-1"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={teacherOnboardingSteps.length}
                aria-valuenow={progress.completedCount}
                aria-label="Onboarding steps complete"
              >
                {teacherOnboardingSteps.map((item) => (
                  <span
                    key={item.slug}
                    className={`h-1.5 rounded-full ${
                      progress.completed[item.slug]
                        ? 'bg-success'
                        : item.slug === step
                          ? 'bg-accent'
                          : 'bg-subtle'
                    }`}
                  />
                ))}
              </div>

              {showSteps ? (
                <ol
                  id="onboarding-step-list"
                  className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
                >
                  {teacherOnboardingSteps.map((item, index) => {
                    const done = progress.completed[item.slug];
                    const reachable = done || index <= furthestIndex;
                    const content = (
                      <>
                        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
                          {done ? (
                            <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                          ) : (
                            <Circle aria-hidden="true" className="size-4 text-ink-muted" />
                          )}
                          Step {index + 1}
                        </span>
                        <span className="text-sm font-semibold">{item.label}</span>
                      </>
                    );

                    return (
                      <li key={item.slug}>
                        {reachable ? (
                          <Link
                            aria-current={item.slug === step ? 'step' : undefined}
                            className={`flex min-h-14 flex-col justify-center rounded-control border px-3 py-2 ${
                              item.slug === step
                                ? 'border-accent bg-accent-soft text-accent-text'
                                : 'border-line bg-surface text-ink hover:bg-subtle'
                            }`}
                            href={teacherOnboardingPath(item.slug)}
                            onClick={() => setShowSteps(false)}
                          >
                            {content}
                          </Link>
                        ) : (
                          <span className="flex min-h-14 flex-col justify-center rounded-control border border-line bg-subtle px-3 py-2 text-ink-muted">
                            {content}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              ) : null}
            </section>

            {lockedStep && lockedStatus !== null ? null : children}
          </div>
        </main>
      </div>
    </OnboardingSaveExitProvider>
  );
}
