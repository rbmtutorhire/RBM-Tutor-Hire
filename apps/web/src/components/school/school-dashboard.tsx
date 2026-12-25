'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ClipboardList,
  FilePenLine,
  KeyRound,
  ListChecks,
  Plus,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { SchoolStatusCard } from '@/components/school/school-status-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import {
  isSchoolContactComplete,
  isSchoolIdentityComplete,
  isSchoolLocationComplete,
  isSchoolOnboardingSubmitted,
} from '@/lib/school-onboarding';
import { cn } from '@/lib/utils';

const primaryLinkClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm transition-colors hover:bg-accent-hover';
const secondaryLinkClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-subtle';
const textLinkClass =
  'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline underline-offset-4';

function dashboardSummary(school: SchoolSummary): string {
  const verifiedFlow = school.onboarding_version === 2;

  if (school.is_active === false) {
    return 'Read your profile and requirements while the account is blocked.';
  }

  if (school.approval_status === 'approved' && !(verifiedFlow && school.verification_required)) {
    return verifiedFlow
      ? 'Your school is verified. Manage requirements and keep your profile current.'
      : 'Manage requirements and keep your school profile current.';
  }

  if (school.approval_status === 'pending') {
    return 'Your profile is with the admin team. Prepare draft requirements in the meantime.';
  }

  if (school.approval_status === 'rejected') {
    return 'Review the admin note, correct your profile and resubmit for verification.';
  }

  if (verifiedFlow && school.verification_required) {
    return 'Check your updated details and resubmit so the admin team can review them.';
  }

  if (!school.profile_completed) {
    return 'Complete your school profile to move it into verification.';
  }

  return verifiedFlow
    ? 'Review your school details and submit them for verification.'
    : 'Finish your school profile and start posting requirements.';
}

function SummaryStat({
  label,
  value,
  hint,
  icon,
  loading = false,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  icon: ReactNode;
  loading?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 px-4 py-3.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
          {label}
        </p>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xl font-semibold leading-none text-primary tabular-nums">
            {loading ? '—' : value}
          </span>
          <span className="text-xs text-ink-muted">
            {hint}
            {loading ? <span className="sr-only">Loading</span> : null}
          </span>
        </p>
      </div>
    </div>
  );
}

function CheckRow({
  done,
  label,
  description,
}: {
  done: boolean;
  label: string;
  description: string;
}) {
  return (
    <li className="flex items-start gap-2.5 py-2.5">
      {done ? (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
      ) : (
        <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />
      )}
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-semibold', done ? 'text-ink' : 'text-ink-secondary')}>
          {label}
        </p>
        <p className="mt-0.5 text-xs leading-5 text-ink-muted">{description}</p>
      </div>
      <span
        className={cn(
          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
          done ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning',
        )}
      >
        {done ? 'Done' : 'Pending'}
      </span>
    </li>
  );
}

export function SchoolDashboard() {
  const { user } = useAuth();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const school = meQuery.data?.school;
  const openCountQuery = useQuery({
    queryKey: ['requirements', 'count', 'open'],
    queryFn: () => api.requirements.list({ status: 'open', page: 1, limit: 1 }),
    enabled: school !== undefined,
  });
  const draftCountQuery = useQuery({
    queryKey: ['requirements', 'count', 'draft'],
    queryFn: () => api.requirements.list({ status: 'draft', page: 1, limit: 1 }),
    enabled: school !== undefined,
  });

  if (user === null) {
    return null;
  }

  if (meQuery.isLoading) {
    return (
      <AppShell>
        <PageLoader label="Loading school dashboard" />
      </AppShell>
    );
  }

  if (meQuery.isError) {
    return (
      <AppShell>
        <Alert variant="error" title="Could not load the school dashboard">
          Refresh the page and try again.
        </Alert>
      </AppShell>
    );
  }

  if (school === undefined) {
    return (
      <AppShell>
        <Alert variant="error" title="School profile missing">
          Contact the admin team. Your account has no school profile row.
        </Alert>
      </AppShell>
    );
  }

  const verifiedFlow = school.onboarding_version === 2;
  const openCount = openCountQuery.data?.pagination.total;
  const draftCount = draftCountQuery.data?.pagination.total;
  const countsLoading =
    (openCountQuery.isLoading && openCountQuery.fetchStatus !== 'idle') ||
    (draftCountQuery.isLoading && draftCountQuery.fetchStatus !== 'idle');
  const countsError = openCountQuery.isError || draftCountQuery.isError;

  const setupChecks = verifiedFlow
    ? [
        {
          label: 'School identity',
          description: 'Legal name, school type and board.',
          done: isSchoolIdentityComplete(school),
        },
        {
          label: 'Location',
          description: 'Address, state and district resolved from PIN.',
          done: isSchoolLocationComplete(school),
        },
        {
          label: 'Authorized contact',
          description: 'Contact details saved and both channels verified.',
          done: isSchoolContactComplete(school),
        },
        {
          label: 'Submitted for review',
          description: 'Sent to the admin team for verification.',
          done: isSchoolOnboardingSubmitted(school),
        },
      ]
    : [
        {
          label: 'School identity',
          description: 'Legal name, school type and board.',
          done: isSchoolIdentityComplete(school),
        },
        {
          label: 'Location',
          description: 'Address and district added.',
          done: isSchoolLocationComplete(school),
        },
        {
          label: 'Authorized contact',
          description: 'Contact person, phone and email saved.',
          done: isSchoolContactComplete(school),
        },
        {
          label: 'Profile submitted',
          description: 'School details completed and sent for review.',
          done: school.profile_completed && school.submitted_at !== null,
        },
      ];

  const setupDone = setupChecks.filter((check) => check.done).length;
  const setupHref =
    verifiedFlow && !isSchoolOnboardingSubmitted(school) ? '/onboarding/school' : '/school/profile';
  const setupLabel =
    verifiedFlow && !isSchoolOnboardingSubmitted(school) ? 'Continue onboarding' : 'Open profile';

  const accountChecks = [
    {
      label: 'Email verified',
      description: 'Sign-in email is confirmed.',
      done: user.email_verified,
    },
    {
      label: 'WhatsApp verified',
      description: 'Mobile number is confirmed on WhatsApp.',
      done: user.whatsapp_verified,
    },
    {
      label: 'Profile completed',
      description: 'Account profile flag is complete.',
      done: user.profile_completed,
    },
  ];

  const accountIncomplete = accountChecks.some((check) => !check.done);

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="space-y-1.5">
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            Dashboard
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            {dashboardSummary(school)}
          </p>
        </header>

        <SchoolStatusCard school={school} />

        {countsError ? (
          <Alert variant="error" title="Could not load requirement counts">
            <p>Refresh the page or try again.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                void openCountQuery.refetch();
                void draftCountQuery.refetch();
              }}
            >
              Try again
            </Button>
          </Alert>
        ) : null}

        <section aria-label="School summary">
          <Card className="overflow-hidden">
            <div className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <SummaryStat
                label="Published"
                value={openCount ?? '—'}
                hint="Live requirements"
                icon={<ClipboardCheck aria-hidden="true" className="size-4" />}
                loading={countsLoading}
              />
              <SummaryStat
                label="Drafts"
                value={draftCount ?? '—'}
                hint="Private requirements"
                icon={<FilePenLine aria-hidden="true" className="size-4" />}
                loading={countsLoading}
              />
              <SummaryStat
                label="Profile setup"
                value={
                  <span>
                    {setupDone}
                    <span className="text-sm font-medium text-ink-muted">
                      /{setupChecks.length}
                    </span>
                  </span>
                }
                hint="Sections ready"
                icon={<ListChecks aria-hidden="true" className="size-4" />}
              />
            </div>
          </Card>
        </section>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-text">
                  <ClipboardList aria-hidden="true" className="size-[1.15rem]" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-ink">Requirements</h2>
                  <p className="mt-0.5 text-sm leading-6 text-ink-secondary">
                    {openCount === undefined
                      ? 'Loading your requirement activity...'
                      : openCount > 0
                        ? `${openCount} published requirement${openCount === 1 ? '' : 's'}`
                        : 'No published requirements yet'}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm leading-6 text-ink-secondary">
                {verifiedFlow && school.approval_status !== 'approved'
                  ? 'Save draft requirements now; publishing unlocks after the school is verified.'
                  : 'Draft a role privately, publish it when ready and manage changes from one place.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {school.is_active === false ? (
                  <span className="inline-flex min-h-11 cursor-not-allowed items-center rounded-control bg-disabled-bg px-4 text-sm font-semibold text-disabled-text">
                    Posting unavailable
                  </span>
                ) : (
                  <Link className={primaryLinkClass} href="/school/requirements/new">
                    <Plus aria-hidden="true" className="size-4" />
                    Post a requirement
                  </Link>
                )}
                <Link className={secondaryLinkClass} href="/school/requirements">
                  View requirements
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                  <ListChecks aria-hidden="true" className="size-[1.15rem]" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-ink">Profile setup</h2>
                  <p className="mt-0.5 text-sm leading-6 text-ink-secondary">
                    {setupDone} of {setupChecks.length} sections ready
                    {verifiedFlow
                      ? ' before admin verification.'
                      : ' to finish your school profile.'}
                  </p>
                </div>
              </div>
              <ul className="mt-3 divide-y divide-line">
                {setupChecks.map((check) => (
                  <CheckRow
                    key={check.label}
                    done={check.done}
                    label={check.label}
                    description={check.description}
                  />
                ))}
              </ul>
              <Link className={`${textLinkClass} mt-2`} href={setupHref}>
                {setupLabel}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </CardContent>
          </Card>
        </div>

        {accountIncomplete ? (
          <Card>
            <CardContent className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">Account</h2>
                  <p className="mt-0.5 text-sm text-ink-secondary">
                    Finish these sign-in and contact checks for this school account.
                  </p>
                </div>
                <Link className={textLinkClass} href="/auth/change-password">
                  <KeyRound aria-hidden="true" className="size-4" />
                  Change password
                </Link>
              </div>
              <div className="mt-3 grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
                {accountChecks.map((check) => (
                  <div
                    key={check.label}
                    className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-b-0 md:border-b-0"
                  >
                    <div className="flex items-start gap-2.5">
                      {check.done ? (
                        <CheckCircle2
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-success"
                        />
                      ) : (
                        <Circle
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-ink-muted"
                        />
                      )}
                      <div>
                        <p className="text-sm font-semibold text-ink">{check.label}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">{check.description}</p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 text-xs font-semibold',
                        check.done ? 'text-success' : 'text-warning',
                      )}
                    >
                      {check.done ? 'Done' : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
              {user.whatsapp_verified ? null : (
                <div className="mt-4 rounded-card border border-line bg-canvas/60 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <UserRound aria-hidden="true" className="size-4 text-primary" />
                    Verify your mobile on WhatsApp
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Confirm your sign-in mobile so account recovery stays available.
                  </p>
                  <Link className={`${textLinkClass} mt-2`} href="/auth/verify-mobile">
                    Verify mobile
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppShell>
  );
}
