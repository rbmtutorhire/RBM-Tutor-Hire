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
import { SchoolStatusCard } from '@/components/school/school-status-card';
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
    <header className="school-topbar sticky top-0 z-30 border-b">
      <div className="mx-auto flex w-full max-w-[68rem] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Logo href="/onboarding/school" className="shrink-0" />
          <span className="hidden rounded-full border border-line bg-surface/80 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-secondary md:inline-flex">
            School onboarding
          </span>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {hasHandler ? (
            <Button variant="outline" size="sm" loading={saving} onClick={() => void saveExit()}>
              {exitLabel}
            </Button>
          ) : null}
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
      className="rounded-card border border-line bg-surface/95 p-4 shadow-[0_12px_36px_rgb(15_23_42/0.06)] sm:p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Onboarding progress
          </p>
          <h2
            id="school-onboarding-progress-heading"
            className="mt-1 text-sm font-semibold text-ink"
          >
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
          className="-mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-primary transition-colors hover:bg-primary-soft/60"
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
        className="mt-4 grid grid-cols-5 gap-1.5"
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
              'h-2.5 rounded-full transition-colors',
              progress.completed[item.slug]
                ? 'bg-success'
                : item.slug === step
                  ? 'bg-primary'
                  : 'bg-line',
            )}
          />
        ))}
      </div>

      {showSteps ? (
        <ol id="school-onboarding-step-list" className="mt-4 grid grid-cols-2 gap-2 xl:grid-cols-1">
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
                      'flex min-h-16 flex-col justify-center gap-0.5 rounded-control border px-3 py-2.5 transition-colors',
                      item.slug === step
                        ? 'border-accent/70 bg-accent-soft text-accent-text shadow-[inset_3px_0_0_var(--color-accent)]'
                        : 'border-line bg-surface text-ink hover:border-line-strong hover:bg-subtle',
                    )}
                    href={schoolOnboardingPath(item.slug)}
                  >
                    {content}
                  </Link>
                ) : (
                  <span className="flex min-h-16 flex-col justify-center gap-0.5 rounded-control border border-dashed border-line bg-subtle/50 px-3 py-2.5 text-ink-muted">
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
    return (
      <div className="school-app school-ambient min-h-dvh bg-canvas">
        <PageLoader label="Loading school onboarding" />
      </div>
    );
  }

  if (meQuery.isError) {
    return (
      <div className="school-app school-ambient flex min-h-dvh items-center justify-center bg-canvas p-4">
        <Alert variant="error" title="Could not load school onboarding" className="w-full max-w-lg">
          Refresh the page and try again.
        </Alert>
      </div>
    );
  }

  if (school === undefined) {
    return (
      <div className="school-app school-ambient flex min-h-dvh items-center justify-center bg-canvas p-4">
        <Alert variant="error" title="School profile missing" className="w-full max-w-lg">
          Contact the admin team. Your account has no school profile row.
        </Alert>
      </div>
    );
  }

  const documentCount = documentsQuery.data?.items.length ?? 0;
  const progress = schoolOnboardingProgress({ school, documentCount });

  return (
    <OnboardingSaveExitProvider>
      <div className="school-app school-ambient min-h-dvh bg-canvas">
        <OnboardingHeader
          exitLabel={exitLabel ?? (step === null ? 'Go to dashboard' : 'Save & exit')}
        />

        <main className="mx-auto w-full max-w-[68rem] px-4 pb-12 pt-6 sm:px-6 sm:pt-8 lg:pt-10">
          {step === null || meta === null ? (
            <div className="mx-auto w-full max-w-[48rem]">{children}</div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem] xl:grid-rows-[auto_auto_1fr] xl:items-start">
              <header className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1">
                {step === schoolOnboardingSteps[0].slug ? (
                  <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
                    School onboarding
                  </p>
                ) : null}
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="scroll-mt-24 font-serif text-3xl font-semibold leading-tight text-primary focus:outline-none sm:text-4xl"
                >
                  {meta.title}
                </h1>
                <p className="max-w-2xl text-base leading-7 text-ink-secondary">
                  {meta.description}
                </p>
              </header>

              <div className="min-w-0 xl:col-start-1 xl:row-start-2">
                <SchoolStatusCard school={school} hideCompletionWarning={progress.allComplete} />
              </div>

              <aside className="min-w-0 xl:sticky xl:top-24 xl:col-start-2 xl:row-span-3 xl:row-start-1 xl:self-start">
                <StepList step={step} school={school} documentCount={documentCount} />
              </aside>

              <div className="min-w-0 xl:col-start-1 xl:row-start-3">{children}</div>
            </div>
          )}
        </main>
      </div>
    </OnboardingSaveExitProvider>
  );
}
