'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Contact, FileText, Inbox, Megaphone } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NumberHealthStrip } from '@/components/whatsapp/number-health-strip';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError } from '@/lib/api-client';
import { whatsappAccountQueryKey } from '@/lib/whatsapp-query-keys';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function MetricTile({
  href,
  icon,
  label,
  value,
  detail,
}: {
  href?: string;
  icon: ReactNode;
  label: string;
  value: string;
  detail: ReactNode;
}) {
  const content = (
    <>
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-2xl font-semibold tabular-nums text-ink sm:mt-4 sm:text-3xl">
          {value}
        </p>
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="mt-0.5 text-xs text-ink-muted sm:mt-1">{detail}</p>
      </div>
      {href === undefined ? null : (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-ink-muted group-hover:text-primary sm:absolute sm:right-5 sm:top-5"
        />
      )}
    </>
  );

  if (href === undefined) {
    return (
      <div
        aria-disabled="true"
        className="flex items-center gap-4 rounded-card border border-line bg-subtle/60 p-4 text-ink-muted sm:block sm:p-5"
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      className="group relative flex h-full items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-card transition-colors hover:border-primary sm:block sm:p-5"
      href={href}
    >
      {content}
    </Link>
  );
}

export default function WhatsAppMarketingPage() {
  const queryClient = useQueryClient();
  const { selectedAccount, selectedAccountId } = useWhatsappAccount();

  const summaryQuery = useQuery({
    queryKey: whatsappAccountQueryKey('summary'),
    queryFn: api.admin.whatsapp.summary,
    refetchInterval: () =>
      typeof document !== 'undefined' && document.visibilityState === 'visible' ? 60_000 : false,
    refetchIntervalInBackground: false,
  });

  const healthQuery = useQuery({
    queryKey: whatsappAccountQueryKey('number-health'),
    queryFn: api.admin.whatsapp.numberHealth,
    refetchInterval: () =>
      typeof document !== 'undefined' && document.visibilityState === 'visible' ? 60_000 : false,
    refetchIntervalInBackground: false,
  });

  const syncHealth = useMutation({
    mutationFn: api.admin.whatsapp.syncNumberHealth,
    onSuccess: async (health) => {
      queryClient.setQueryData(whatsappAccountQueryKey('number-health'), health);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'campaigns'] }),
      ]);
    },
  });

  const summary = summaryQuery.data;

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-5 sm:space-y-6">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold text-ink">WhatsApp Marketing</h1>
            <p className="text-sm text-ink-secondary">
              Import contacts, send approved templates and follow number health from one place.
            </p>
          </header>

          {summaryQuery.isError ? (
            <Alert variant="error" title="WhatsApp overview could not be loaded">
              <p>{errorMessage(summaryQuery.error, 'Check your connection and try again.')}</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={() => void summaryQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : null}

          {summaryQuery.isPending ? (
            <div className="space-y-4" aria-busy="true" aria-label="Loading WhatsApp overview">
              <div className="h-56 animate-pulse rounded-card bg-subtle sm:h-40 lg:h-32" />
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <div
                    key={index}
                    className="h-28 animate-pulse rounded-card bg-subtle sm:h-44"
                  />
                ))}
              </div>
              <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-6">
                <div className="h-5 w-40 animate-pulse rounded bg-subtle" />
                <div className="mt-2 h-4 w-72 max-w-full animate-pulse rounded bg-subtle" />
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {Array.from({ length: 3 }, (_, index) => (
                    <div key={index} className="h-28 animate-pulse rounded-card bg-subtle" />
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {summary === undefined ? null : (
            <>
              <NumberHealthStrip
                summary={summary}
                health={healthQuery.data}
                syncing={syncHealth.isPending}
                syncError={
                  syncHealth.error !== null
                    ? errorMessage(syncHealth.error, 'Number health could not be synced.')
                    : healthQuery.error !== null
                      ? errorMessage(healthQuery.error, 'Number health could not be loaded.')
                      : null
                }
                timeZone={selectedAccount?.timezone ?? 'Asia/Kolkata'}
                onSync={() => syncHealth.mutate()}
              />

              <ul
                aria-label="Account overview"
                className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
              >
                <li>
                  <MetricTile
                    href="/admin/whatsapp/contacts"
                    icon={<Contact aria-hidden="true" className="size-5" />}
                    label="Contacts"
                    value={String(summary.contacts_total)}
                    detail="Active and archived contacts across all audiences."
                  />
                </li>
                <li>
                  <MetricTile
                    href="/admin/whatsapp/templates"
                    icon={<FileText aria-hidden="true" className="size-5" />}
                    label="Approved templates"
                    value={String(summary.templates_approved)}
                    detail={
                      summary.templates_pending > 0 ? (
                        <span className="font-semibold text-warning">
                          {summary.templates_pending} pending Meta review.
                        </span>
                      ) : (
                        'No templates pending Meta review.'
                      )
                    }
                  />
                </li>
                <li>
                  <MetricTile
                    href="/admin/whatsapp/campaigns"
                    icon={<Megaphone aria-hidden="true" className="size-5" />}
                    label="Running campaigns"
                    value={String(summary.running_campaigns)}
                    detail="Campaigns sending or paused mid-run."
                  />
                </li>
                <li>
                  <MetricTile
                    href="/admin/whatsapp/inbox"
                    icon={<Inbox aria-hidden="true" className="size-5" />}
                    label="Unread messages"
                    value={String(summary.unread_total)}
                    detail={`${summary.window_open_total} conversations with an open service window.`}
                  />
                </li>
              </ul>

              <Card>
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <section
                    aria-labelledby="audience-breakdown-heading"
                    className="space-y-3"
                  >
                    <div>
                      <h2
                        id="audience-breakdown-heading"
                        className="text-base font-semibold text-ink"
                      >
                        Audience breakdown
                      </h2>
                      <p className="text-sm text-ink-secondary">
                        Account-wide totals split by audience. Open an audience to work inside it.
                      </p>
                    </div>
                    <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
                      {summary.audience_breakdown.map((audience) => (
                        <li key={audience.audience_id}>
                          <Link
                            href={{
                              pathname: '/admin/whatsapp/contacts',
                              query: {
                                ...(selectedAccountId === null
                                  ? {}
                                  : { account: selectedAccountId }),
                                audience: audience.audience_id,
                              },
                            }}
                            className="group flex h-full flex-col gap-3 rounded-card border border-line p-4 transition-colors hover:border-primary"
                          >
                            <span className="flex items-start justify-between gap-3">
                              <span className="flex min-w-0 flex-wrap items-center gap-2">
                                <span className="font-semibold text-ink">{audience.name}</span>
                                {audience.is_active ? null : (
                                  <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                                    Inactive
                                  </span>
                                )}
                              </span>
                              <ChevronRight
                                aria-hidden="true"
                                className="size-4 shrink-0 text-ink-muted group-hover:text-primary"
                              />
                            </span>
                            <span className="grid grid-cols-3 gap-2">
                              <span className="min-w-0">
                                <span className="block text-base font-semibold tabular-nums text-ink">
                                  {audience.contacts_total}
                                </span>
                                <span className="block text-xs leading-4 text-ink-muted">
                                  Contacts
                                </span>
                              </span>
                              <span className="min-w-0">
                                <span className="block text-base font-semibold tabular-nums text-ink">
                                  {audience.running_campaigns}
                                </span>
                                <span className="block text-xs leading-4 text-ink-muted">
                                  Running campaigns
                                </span>
                              </span>
                              <span className="min-w-0">
                                <span className="block text-base font-semibold tabular-nums text-ink">
                                  {audience.unread_total}
                                </span>
                                <span className="block text-xs leading-4 text-ink-muted">
                                  Unread
                                </span>
                              </span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
