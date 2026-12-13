'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';

const stepLabels: Record<string, string> = {
  mobile_verification: 'Mobile verification',
  personal_details: 'Personal details',
  subjects_classes: 'Subjects and classes',
  qualifications: 'Qualifications',
  locations: 'Locations',
  documents: 'Documents',
  agreement: 'Agreement',
  review: 'Review',
  status: 'Status',
};

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function FunnelContent() {
  const today = new Date();
  const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [from, setFrom] = useState(isoDate(thirtyDaysAgo));
  const [to, setTo] = useState(isoDate(today));

  const funnelQuery = useQuery({
    queryKey: ['admin', 'onboarding', 'funnel', from, to],
    queryFn: () =>
      api.admin.onboarding.funnel({
        from: new Date(`${from}T00:00:00.000Z`).toISOString(),
        to: new Date(`${to}T23:59:59.999Z`).toISOString(),
      }),
  });

  const funnel = funnelQuery.data;

  return (
    <AppShell>
      <div className="space-y-8">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Admin
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            Onboarding funnel
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            Aggregate step starts, completions and drops. This view never joins events to a named
            teacher.
          </p>
        </header>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Date range</h2>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-semibold text-ink">
                From
                <Input
                  type="date"
                  value={from}
                  max={to}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </label>
              <label className="space-y-2 text-sm font-semibold text-ink">
                To
                <Input
                  type="date"
                  value={to}
                  min={from}
                  onChange={(event) => setTo(event.target.value)}
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {funnelQuery.isLoading ? <PageLoader label="Loading funnel" /> : null}

        {funnelQuery.isError ? (
          <Alert variant="error" title="Could not load the funnel">
            Check the date range and try again.
          </Alert>
        ) : null}

        {funnel !== undefined ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { label: 'Started', value: funnel.totals.started },
                { label: 'Submitted', value: funnel.totals.submitted },
                { label: 'Approved', value: funnel.totals.approved },
                { label: 'Rejected', value: funnel.totals.rejected },
                { label: 'Resubmitted', value: funnel.totals.resubmitted },
              ].map((item) => (
                <Card key={item.label}>
                  <CardContent className="pt-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                      {item.label}
                    </p>
                    <p className="mt-1 font-serif text-3xl font-semibold text-primary">
                      {item.value}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Step</th>
                    <th className="px-4 py-3">Started</th>
                    <th className="px-4 py-3">Completed</th>
                    <th className="px-4 py-3">Dropped</th>
                    <th className="px-4 py-3">Conversion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {funnel.steps.map((step) => (
                    <tr key={step.step}>
                      <td className="px-4 py-3 font-semibold text-ink">
                        {stepLabels[step.step] ?? step.step}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">{step.started}</td>
                      <td className="px-4 py-3 text-ink-secondary">{step.completed}</td>
                      <td className="px-4 py-3 text-ink-secondary">{step.dropped}</td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {step.conversion_rate === null
                          ? '—'
                          : `${Math.round(step.conversion_rate * 100)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 lg:hidden">
              {funnel.steps.map((step) => (
                <Card key={step.step}>
                  <CardContent className="space-y-2 pt-5">
                    <p className="font-semibold text-ink">{stepLabels[step.step] ?? step.step}</p>
                    <p className="text-sm text-ink-secondary">
                      Started {step.started} · Completed {step.completed} · Dropped {step.dropped}
                    </p>
                    <p className="text-sm text-ink-secondary">
                      Conversion:{' '}
                      {step.conversion_rate === null
                        ? 'not available'
                        : `${Math.round(step.conversion_rate * 100)}%`}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function AdminOnboardingFunnelPage() {
  return (
    <RoleGuard role="admin">
      <FunnelContent />
    </RoleGuard>
  );
}
