'use client';

import type { TeacherRequest, TeacherSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Inbox,
  KeyRound,
  Smartphone,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { TeacherRequestCard } from '@/components/requests/teacher-request-card';
import { TeacherStatusCard } from '@/components/teacher/teacher-status-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const linkClass =
  'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline';

function deadlineValue(request: TeacherRequest): number {
  if (request.expires_at === null) {
    return Number.POSITIVE_INFINITY;
  }

  const value = Date.parse(request.expires_at);
  return Number.isNaN(value) ? Number.POSITIVE_INFINITY : value;
}

function teacherDashboardSummary(teacher: TeacherSummary, profileCompleted: boolean): string {
  if (teacher.is_banned || teacher.account_status === 'suspended') {
    return 'Review your account status and contact the admin team if you need help.';
  }

  if (teacher.approval_status === 'approved') {
    return 'Your profile is approved. Reply to requests before their deadline and track interviews here.';
  }

  if (teacher.approval_status === 'pending') {
    return 'Your profile is with the admin team. Check your submitted details while you wait.';
  }

  if (teacher.approval_status === 'rejected') {
    return 'Review the admin note, correct your profile and resubmit for review.';
  }

  if (!profileCompleted) {
    return 'Finish onboarding and submit your profile for admin review.';
  }

  return 'Review your profile and submit it for admin review.';
}

function SummaryStat({
  label,
  value,
  hint,
  icon,
  href,
  loading = false,
}: {
  label: string;
  value: number | undefined;
  hint: string;
  icon: ReactNode;
  href?: string;
  loading?: boolean;
}) {
  const content = (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-[0.1em] text-ink-muted">
          {label}
        </span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-serif text-2xl font-semibold leading-none text-primary tabular-nums">
            {value === undefined ? '—' : value}
          </span>
          <span
            className={
              href === undefined
                ? 'text-xs text-ink-muted'
                : 'text-xs font-semibold text-primary underline underline-offset-2'
            }
          >
            {hint}
            {loading ? <span className="sr-only"> Loading</span> : null}
          </span>
        </span>
      </span>
    </>
  );

  if (href !== undefined) {
    return (
      <Link
        className="flex min-h-14 min-w-0 items-center gap-3 px-4 py-3.5 transition-colors hover:bg-subtle/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        href={href}
      >
        {content}
      </Link>
    );
  }

  return <div className="flex min-h-14 min-w-0 items-center gap-3 px-4 py-3.5">{content}</div>;
}

export function TeacherDashboard() {
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.me.get,
  });
  const me = meQuery.data;
  const teacher = me?.teacher;
  const requestsQuery = useQuery({
    queryKey: ['teacher', 'requests'],
    queryFn: () => api.teacher.requests.list(),
    enabled: teacher !== undefined,
  });

  if (meQuery.isLoading) {
    return (
      <AppShell>
        <PageLoader label="Loading your dashboard" />
      </AppShell>
    );
  }

  if (meQuery.isError || me === undefined || teacher === undefined) {
    return (
      <AppShell>
        <div className="space-y-3">
          <Alert variant="error" title="Could not load your dashboard">
            Check your connection and try again.
          </Alert>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void meQuery.refetch()}
          >
            Try again
          </Button>
        </div>
      </AppShell>
    );
  }

  const user = me.user;
  const visibleRequests = (requestsQuery.data?.items ?? []).filter(
    (request) => request.status !== 'sourced',
  );
  const awaitingRequests = visibleRequests.filter((request) => request.status === 'sent');
  const nextRequest = [...awaitingRequests].sort(
    (first, second) => deadlineValue(first) - deadlineValue(second),
  )[0];
  const interviewCount = visibleRequests.filter(
    (request) =>
      request.interview?.status === 'scheduled' || request.status === 'interview_scheduled',
  ).length;
  const requestCount = (value: number): number | undefined =>
    requestsQuery.isSuccess ? value : undefined;
  const firstName = teacher.full_name.trim().split(/\s+/)[0] ?? teacher.full_name;
  const checks = [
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
      description: 'Onboarding profile is complete.',
      done: user.profile_completed,
    },
  ];
  const accountIncomplete = checks.some((check) => !check.done);

  return (
    <AppShell>
      <div className="space-y-5">
        <TeacherStatusCard teacher={teacher} profileCompleted={user.profile_completed} />

        <header className="space-y-1.5">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Hello, {firstName}
          </p>
          <h1 className="break-words font-serif text-3xl font-semibold leading-tight text-primary sm:text-4xl">
            Teacher dashboard
          </h1>
          <p className="max-w-2xl text-base leading-7 text-ink-secondary">
            {teacherDashboardSummary(teacher, user.profile_completed)}
          </p>
        </header>

        <section aria-label="Teacher summary">
          <Card className="overflow-hidden">
            <div className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <SummaryStat
                label="Awaiting reply"
                value={requestCount(awaitingRequests.length)}
                hint="View requests"
                href="/teacher/requests"
                icon={<Inbox aria-hidden="true" className="size-4" />}
                loading={requestsQuery.isLoading}
              />
              <SummaryStat
                label="Interviews"
                value={requestCount(interviewCount)}
                hint="View responses"
                href="/teacher/responses"
                icon={<CalendarDays aria-hidden="true" className="size-4" />}
                loading={requestsQuery.isLoading}
              />
              <SummaryStat
                label="Commission pending"
                value={undefined}
                hint="Not available yet"
                icon={<Wallet aria-hidden="true" className="size-4" />}
              />
            </div>
          </Card>
        </section>

        <div className="space-y-5">
          {nextRequest !== undefined ? (
            <TeacherRequestCard
              request={nextRequest}
              eyebrow="Next request"
              onExpired={() => void requestsQuery.refetch()}
            />
          ) : (
            <Card>
              <div className="space-y-1 border-b border-line p-4 sm:p-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-accent-text">
                  Next request
                </p>
              </div>

              <div className="space-y-4 p-4 sm:p-6">
                {requestsQuery.isLoading ? (
                  <p className="text-sm text-ink-secondary" role="status">
                    Loading your requests…
                  </p>
                ) : null}

                {requestsQuery.isError ? (
                  <div className="space-y-3">
                    <Alert variant="error" title="Could not load requests">
                      Check your connection and try again.
                    </Alert>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => void requestsQuery.refetch()}
                    >
                      Try again
                    </Button>
                  </div>
                ) : null}

                {requestsQuery.isSuccess ? (
                  <div className="space-y-3">
                    <p className="text-sm leading-6 text-ink-secondary">
                      {visibleRequests.length === 0
                        ? 'No teaching requests yet. Requests shared with you will appear here.'
                        : 'No request is waiting for your reply right now.'}
                    </p>
                    <Link className={linkClass} href="/teacher/responses">
                      View all responses
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </div>
                ) : null}
              </div>
            </Card>
          )}

          {accountIncomplete ? (
            <Card>
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-ink">Account</h2>
                    <p className="mt-0.5 text-sm leading-6 text-ink-secondary">
                      Finish these sign-in and contact checks for your teacher account.
                    </p>
                  </div>
                  <Link className={linkClass} href="/auth/change-password">
                    <KeyRound aria-hidden="true" className="size-4" />
                    Change password
                  </Link>
                </div>
                <div className="mt-3 grid gap-x-8 md:grid-cols-3">
                  {checks.map((check) => (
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
                          <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                            {check.description}
                          </p>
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
                      <Smartphone aria-hidden="true" className="size-4 text-primary" />
                      Verify your mobile on WhatsApp
                    </p>
                    <p className="mt-1 text-sm leading-6 text-ink-secondary">
                      Confirm your sign-in mobile so requests and updates reach you.
                    </p>
                    <Link className={`${linkClass} mt-2`} href="/onboarding/teacher/mobile">
                      Verify mobile
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
