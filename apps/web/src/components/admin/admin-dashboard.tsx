'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  ClipboardList,
  ListFilter,
  ReceiptText,
  RefreshCw,
  SquareKanban,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { adminHasPermission } from '@/lib/admin-permissions';
import { api } from '@/lib/api-client';

const textLinkClass =
  'inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary underline underline-offset-4 hover:text-primary-hover';

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function SummaryTile({
  label,
  value,
  hint,
  href,
  icon,
  loading,
  error,
}: {
  label: string;
  value: number | undefined;
  hint: string;
  href: string;
  icon: ReactNode;
  loading: boolean;
  error: boolean;
}) {
  const showValue = !loading && !error && value !== undefined;

  return (
    <Link
      href={href}
      aria-busy={loading || undefined}
      className="group flex min-h-16 min-w-0 items-center gap-3 bg-surface px-4 py-3.5 transition-colors hover:bg-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
          {label}
        </span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-serif text-2xl font-semibold leading-none text-primary tabular-nums">
            {showValue ? value : '—'}
          </span>
          <span className="text-xs text-ink-muted">
            {error ? 'Unavailable' : hint}
            {loading ? <span className="sr-only"> Loading</span> : null}
          </span>
        </span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none group-hover:translate-x-0.5 group-hover:text-primary"
      />
    </Link>
  );
}

function QueueRow({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  return (
    <li className="py-3 first:pt-3 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-sm leading-6 text-ink-secondary">{description}</p>
        </div>
        <Link className={textLinkClass} href={href}>
          {action}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </li>
  );
}

function countSummary(
  state: { value: number | undefined; loading: boolean; error: boolean },
  nonZero: (count: number) => string,
  zero: string,
): string {
  if (state.error) {
    return 'Count unavailable. Open the queue to check.';
  }

  if (state.loading || state.value === undefined) {
    return 'Loading current count...';
  }

  return state.value === 0 ? zero : nonZero(state.value);
}

export function AdminDashboard() {
  const { user } = useAuth();
  const admin = user?.role === 'admin' ? user.admin : undefined;
  const canSeeTeachers = adminHasPermission(admin, 'teachers_pending') || adminHasPermission(admin, 'teachers');
  const canSeeSchools = adminHasPermission(admin, 'schools');
  const canSeeRequirements = adminHasPermission(admin, 'requirements');
  const canSeePipeline = adminHasPermission(admin, 'pipeline');
  const canSeeRequests = canSeePipeline || canSeeRequirements;
  const canSeeFunnel = adminHasPermission(admin, 'onboarding_funnel');
  const canSeeFinance =
    adminHasPermission(admin, 'commissions') || adminHasPermission(admin, 'invoices');
  const pendingTeachersQuery = useQuery({
    queryKey: ['admin', 'teachers', 'pending', 'count'],
    queryFn: () => api.admin.teachers.list({ approval_status: 'pending', page: 1, limit: 1 }),
    enabled: canSeeTeachers,
  });
  const pendingSchoolsQuery = useQuery({
    queryKey: ['admin', 'schools', 'pending', 'count'],
    queryFn: () => api.admin.schools.list({ approval_status: 'pending', page: 1, limit: 1 }),
    enabled: canSeeSchools,
  });
  const openRequirementsQuery = useQuery({
    queryKey: ['admin', 'requirements', 'open', 'count'],
    queryFn: () => api.requirements.list({ status: 'open', page: 1, limit: 1 }),
    enabled: canSeeRequirements,
  });
  const pipelineQuery = useQuery({
    queryKey: ['admin', 'requests', 'total', 'count'],
    queryFn: () => api.admin.requests.list({ page: 1, limit: 1 }),
    enabled: canSeeRequests,
  });

  const pendingTeachers = pendingTeachersQuery.data?.pagination.total;
  const pendingSchools = pendingSchoolsQuery.data?.pagination.total;
  const openRequirements = openRequirementsQuery.data?.pagination.total;
  const pipelineTotal = pipelineQuery.data?.pagination.total;

  const countQueries = [
    ...(canSeeTeachers ? [pendingTeachersQuery] : []),
    ...(canSeeSchools ? [pendingSchoolsQuery] : []),
    ...(canSeeRequirements ? [openRequirementsQuery] : []),
    ...(canSeeRequests ? [pipelineQuery] : []),
  ] as const;
  const countsError = countQueries.some((query) => query.isError);
  const retrying = countQueries.some((query) => query.isError && query.isFetching);

  function retryFailedCounts(): void {
    for (const query of countQueries) {
      if (query.isError) {
        void query.refetch();
      }
    }
  }

  const teacherQueueText = countSummary(
    {
      value: pendingTeachers,
      loading: pendingTeachersQuery.isLoading,
      error: pendingTeachersQuery.isError,
    },
    (count) => `${plural(count, 'teacher')} waiting for review.`,
    'No teacher submissions are waiting for review.',
  );
  const schoolQueueText = countSummary(
    {
      value: pendingSchools,
      loading: pendingSchoolsQuery.isLoading,
      error: pendingSchoolsQuery.isError,
    },
    (count) => `${plural(count, 'school')} waiting for verification.`,
    'No school submissions are waiting for verification.',
  );
  const requirementsText = countSummary(
    {
      value: openRequirements,
      loading: openRequirementsQuery.isLoading,
      error: openRequirementsQuery.isError,
    },
    (count) => `${plural(count, 'requirement')} live in the marketplace.`,
    'No open requirements right now.',
  );
  const pipelineText = countSummary(
    {
      value: pipelineTotal,
      loading: pipelineQuery.isLoading,
      error: pipelineQuery.isError,
    },
    (count) => `${plural(count, 'request')} in the pipeline.`,
    'No requests in the pipeline yet.',
  );
  const hasSummaryTiles = canSeeTeachers || canSeeSchools || canSeeRequirements || canSeeRequests;
  const showApprovalsCard = canSeeTeachers || canSeeSchools || canSeeFunnel;
  const showMarketplaceCard = canSeeRequirements || canSeePipeline;

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="space-y-1.5">
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            Dashboard
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            Review teacher and school submissions, monitor live requirements and keep requests moving
            through the pipeline.
          </p>
        </header>

        {countsError ? (
          <Alert variant="error" title="Could not load some counts">
            <p>Refresh the page or try again.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              loading={retrying}
              leadingIcon={<RefreshCw aria-hidden="true" className="size-4" />}
              onClick={retryFailedCounts}
            >
              Try again
            </Button>
          </Alert>
        ) : null}

        {hasSummaryTiles ? (
          <section aria-label="Operations summary">
            <Card className="overflow-hidden">
              <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
                {canSeeTeachers ? (
                  <SummaryTile
                    label="Pending teachers"
                    value={pendingTeachers}
                    hint="Awaiting review"
                    href="/admin/teachers?view=pending"
                    icon={<ClipboardCheck aria-hidden="true" className="size-4" />}
                    loading={pendingTeachersQuery.isLoading}
                    error={pendingTeachersQuery.isError}
                  />
                ) : null}
                {canSeeSchools ? (
                  <SummaryTile
                    label="Pending schools"
                    value={pendingSchools}
                    hint="Awaiting verification"
                    href="/admin/schools?approval=pending"
                    icon={<Building2 aria-hidden="true" className="size-4" />}
                    loading={pendingSchoolsQuery.isLoading}
                    error={pendingSchoolsQuery.isError}
                  />
                ) : null}
                {canSeeRequirements ? (
                  <SummaryTile
                    label="Open requirements"
                    value={openRequirements}
                    hint="Live roles"
                    href="/admin/requirements"
                    icon={<ClipboardList aria-hidden="true" className="size-4" />}
                    loading={openRequirementsQuery.isLoading}
                    error={openRequirementsQuery.isError}
                  />
                ) : null}
                {canSeeRequests ? (
                  <SummaryTile
                    label="Pipeline requests"
                    value={pipelineTotal}
                    hint="All stages"
                    href="/admin/requests"
                    icon={<SquareKanban aria-hidden="true" className="size-4" />}
                    loading={pipelineQuery.isLoading}
                    error={pipelineQuery.isError}
                  />
                ) : null}
              </div>
            </Card>
          </section>
        ) : null}

        {showApprovalsCard || showMarketplaceCard ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {showApprovalsCard ? (
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-text">
                      <ClipboardCheck aria-hidden="true" className="size-[1.15rem]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-ink">Approval queues</h2>
                      <p className="mt-0.5 text-sm leading-6 text-ink-secondary">
                        Review pending teacher and school submissions.
                      </p>
                    </div>
                  </div>

                  {canSeeTeachers || canSeeSchools ? (
                    <ul className="mt-4 divide-y divide-line border-t border-line">
                      {canSeeTeachers ? (
                        <QueueRow
                          title="Teachers"
                          description={teacherQueueText}
                          href="/admin/teachers?view=pending"
                          action="Review pending teachers"
                        />
                      ) : null}
                      {canSeeSchools ? (
                        <QueueRow
                          title="Schools"
                          description={schoolQueueText}
                          href="/admin/schools?approval=pending"
                          action="Review pending schools"
                        />
                      ) : null}
                    </ul>
                  ) : null}

                  {canSeeFunnel ? (
                    <div className="mt-2 border-t border-line pt-2">
                      <Link className={textLinkClass} href="/admin/onboarding/funnel">
                        <ListFilter aria-hidden="true" className="size-4" />
                        Onboarding funnel
                        <ArrowRight aria-hidden="true" className="size-4" />
                      </Link>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}

            {showMarketplaceCard ? (
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                      <SquareKanban aria-hidden="true" className="size-[1.15rem]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-ink">Marketplace activity</h2>
                      <p className="mt-0.5 text-sm leading-6 text-ink-secondary">
                        Monitor live requirements and requests moving through the pipeline.
                      </p>
                    </div>
                  </div>

                  <ul className="mt-4 divide-y divide-line border-t border-line">
                    {canSeeRequirements ? (
                      <QueueRow
                        title="Requirements"
                        description={requirementsText}
                        href="/admin/requirements"
                        action="Open requirements"
                      />
                    ) : null}
                    {canSeeRequests ? (
                      <QueueRow
                        title="Pipeline"
                        description={pipelineText}
                        href="/admin/requests"
                        action={canSeePipeline ? 'Open pipeline' : 'Open requests'}
                      />
                    ) : null}
                  </ul>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}

        {canSeeFinance ? (
          <Card>
            <CardContent className="flex flex-wrap items-start gap-4 p-5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                <Wallet aria-hidden="true" className="size-[1.15rem]" />
              </span>
              <div className="min-w-0 flex-1 basis-64">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-ink">Commissions and invoices</h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                    <ReceiptText aria-hidden="true" className="size-3.5" />
                    Coming later
                  </span>
                </div>
                <p className="mt-1 text-sm leading-6 text-ink-secondary">
                  Commission and invoice tools are not enabled in this workspace yet. No financial
                  totals are shown until those screens are available.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppShell>
  );
}
