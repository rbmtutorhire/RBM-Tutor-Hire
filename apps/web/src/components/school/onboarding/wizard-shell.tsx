'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, Circle, Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/components/auth-provider';
import {
  OnboardingSaveExitProvider,
  useOnboardingNavigationGuard,
  useOnboardingSaveExitControls,
} from '@/components/onboarding/save-exit';
import { SchoolStatusBanner } from '@/components/school/school-status-banner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import {
  schoolOnboardingPath,
  schoolOnboardingProgress,
  schoolOnboardingStep,
  schoolOnboardingSteps,
  schoolOnboardingUnlocked,
  type SchoolOnboardingStepSlug,
} from '@/lib/school-onboarding';
import { cn } from '@/lib/utils';

const savedAtFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

function OnboardingHeader({ exitLabel }: { exitLabel: string }) {
  const { logout } = useAuth();
  const router = useRouter();
  const { hasHandler, saveExit, saving } = useOnboardingSaveExitControls();
  const { guardNavigation } = useOnboardingNavigationGuard();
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
      <div className="mx-auto flex w-full max-w-[45rem] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Logo href="/onboarding/school" className="shrink-0" />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            loading={saving}
            disabled={!hasHandler}
            onClick={() => void saveExit()}
          >
            {exitLabel}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={signingOut}
            onClick={() => guardNavigation(() => void signOut())}
          >
            Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}

function StepList({
  step,
  school,
  documentCount,
}: {
  step: SchoolOnboardingStepSlug;
  school: SchoolSummary;
  documentCount: number;
}) {
  const [showSteps, setShowSteps] = useState(false);
  const progress = schoolOnboardingProgress({ school, documentCount });
  const unlocked = schoolOnboardingUnlocked(progress);
  const stepIndex = schoolOnboardingSteps.findIndex((item) => item.slug === step);

  return (
    <section
      aria-labelledby="school-onboarding-progress-heading"
      className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="school-onboarding-progress-heading" className="text-sm font-semibold text-ink">
            Step {stepIndex + 1} of {schoolOnboardingSteps.length}
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {progress.requiredCompletedCount} of {progress.requiredCount} required sections saved
            &middot; Documents optional
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {school.updated_at === null
              ? 'Not saved yet'
              : `Last saved ${savedAtFormatter.format(new Date(school.updated_at))} IST`}
          </p>
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary"
          aria-controls="school-onboarding-step-list"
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
        className="mt-3 grid grid-cols-5 gap-1"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={schoolOnboardingSteps.length}
        aria-valuenow={progress.completedCount}
        aria-label="School onboarding steps complete"
      >
        {schoolOnboardingSteps.map((item) => (
          <span
            key={item.slug}
            className={cn(
              'h-2 rounded-full',
              progress.completed[item.slug]
                ? 'bg-success'
                : item.slug === step
                  ? 'bg-primary'
                  : 'bg-subtle',
            )}
          />
        ))}
      </div>

      {showSteps ? (
        <ol id="school-onboarding-step-list" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {schoolOnboardingSteps.map((item, index) => {
            const done = progress.completed[item.slug];
            const reachable = unlocked[item.slug];
            const content = (
              <>
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
                  {done ? (
                    <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                  ) : reachable ? (
                    <Circle aria-hidden="true" className="size-4 text-ink-muted" />
                  ) : (
                    <Lock aria-hidden="true" className="size-4 text-ink-muted" />
                  )}
                  Step {index + 1}
                </span>
                <span className="text-sm font-semibold">{item.label}</span>
                {'optional' in item && item.optional ? (
                  <span className="text-xs text-ink-muted">Optional</span>
                ) : null}
              </>
            );

            return (
              <li key={item.slug}>
                {reachable ? (
                  <Link
                    aria-current={item.slug === step ? 'step' : undefined}
                    className={cn(
                      'flex min-h-14 flex-col justify-center rounded-control border px-3 py-2',
                      item.slug === step
                        ? 'border-accent bg-accent-soft text-accent-text'
                        : 'border-line bg-surface text-ink hover:bg-subtle',
                    )}
                    href={schoolOnboardingPath(item.slug)}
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
  );
}

export function SchoolOnboardingShell({
  step,
  children,
  exitLabel,
}: {
  step: SchoolOnboardingStepSlug | null;
  children: ReactNode;
  exitLabel?: string;
}) {
  const meta = step === null ? null : schoolOnboardingStep(step);
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const documentsQuery = useQuery({
    queryKey: ['school', 'documents'],
    queryFn: () => api.me.school.documents.list(),
    enabled: step !== null && meQuery.data?.school !== undefined,
  });
  const school = meQuery.data?.school;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step !== null) {
      headingRef.current?.focus();
    }
  }, [step]);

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

  const documentCount = documentsQuery.data?.items.length ?? 0;
  const progress = schoolOnboardingProgress({ school, documentCount });

  return (
    <OnboardingSaveExitProvider>
      <div className="min-h-dvh bg-canvas">
        <OnboardingHeader
          exitLabel={exitLabel ?? (step === null ? 'Go to dashboard' : 'Save & exit')}
        />

        <main className="mx-auto w-full max-w-[45rem] px-4 pb-32 pt-6 sm:px-6 sm:pb-12 sm:pt-10">
          {step === null || meta === null ? (
            children
          ) : (
            <div className="space-y-6">
              <header className="space-y-3">
                {step === schoolOnboardingSteps[0].slug ? (
                  <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
                    School onboarding
                  </p>
                ) : null}
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="font-serif text-3xl font-semibold leading-tight text-primary focus:outline-none sm:text-4xl"
                >
                  {meta.title}
                </h1>
                <p className="max-w-2xl text-base leading-7 text-ink-secondary">
                  {meta.description}
                </p>
              </header>

              <SchoolStatusBanner school={school} hideCompletionWarning={progress.allComplete} />

              <StepList step={step} school={school} documentCount={documentCount} />

              {children}
            </div>
          )}
        </main>
      </div>
    </OnboardingSaveExitProvider>
  );
}
