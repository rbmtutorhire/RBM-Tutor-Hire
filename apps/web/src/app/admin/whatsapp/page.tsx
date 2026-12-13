'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Contact, FileText, Inbox, Megaphone } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NumberHealthStrip } from '@/components/whatsapp/number-health-strip';
import { api, ApiError } from '@/lib/api-client';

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
  detail: string;
}) {
  const content = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
          {icon}
        </span>
        {href === undefined ? null : (
          <ArrowRight aria-hidden="true" className="size-4 text-ink-muted" />
        )}
      </div>
      <p className="mt-4 text-3xl font-semibold tabular-nums text-ink">{value}</p>
      <p className="mt-1 text-sm font-semibold text-ink">{label}</p>
      <p className="mt-1 text-xs text-ink-muted">{detail}</p>
    </>
  );

  if (href === undefined) {
    return (
      <div
        aria-disabled="true"
        className="rounded-card border border-line bg-subtle/60 p-5 text-ink-muted"
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      className="block h-full rounded-card border border-line bg-surface p-5 shadow-card hover:border-primary"
      href={href}
    >
      {content}
    </Link>
  );
}

export default function WhatsAppMarketingPage() {
  const queryClient = useQueryClient();

  const summaryQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'summary'],
    queryFn: api.admin.whatsapp.summary,
    refetchInterval: 60_000,
  });

  const healthQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'number-health'],
    queryFn: api.admin.whatsapp.numberHealth,
    refetchInterval: 60_000,
  });

  const syncHealth = useMutation({
    mutationFn: api.admin.whatsapp.syncNumberHealth,
    onSuccess: async (health) => {
      queryClient.setQueryData(['admin', 'whatsapp', 'number-health'], health);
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
        <div className="space-y-6">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold text-ink">WhatsApp Marketing</h1>
            <p className="text-sm text-ink-secondary">
              Import contacts, send approved templates and follow number health from one place.
            </p>
          </header>

          {summaryQuery.isError ? (
            <Alert variant="error" title="WhatsApp overview could not be loaded">
              <p>Check your connection and try again.</p>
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
              <div className="h-32 animate-pulse rounded-card bg-subtle" />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="h-44 animate-pulse rounded-card bg-subtle" />
                ))}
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
                  syncHealth.error instanceof ApiError
                    ? syncHealth.error.message
                    : healthQuery.error instanceof ApiError
                      ? healthQuery.error.message
                      : null
                }
                onSync={() => syncHealth.mutate()}
              />

              {summary.is_send_blocked ? (
                <Alert variant="warning" title="Sending is paused">
                  Number quality is not GREEN. Running campaigns are paused and new broadcasts
                  cannot start until quality returns.
                </Alert>
              ) : null}

              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <li>
                  <MetricTile
                    href="/admin/whatsapp/contacts"
                    icon={<Contact aria-hidden="true" className="size-5" />}
                    label="Contacts"
                    value={String(summary.contacts_total)}
                    detail="Active and archived contacts in the database."
                  />
                </li>
                <li>
                  <MetricTile
                    href="/admin/whatsapp/templates"
                    icon={<FileText aria-hidden="true" className="size-5" />}
                    label="Approved templates"
                    value={String(summary.templates_approved)}
                    detail={`${summary.templates_pending} pending Meta review.`}
                  />
                </li>
                <li>
                  <MetricTile
                    href="/admin/whatsapp/campaigns"
                    icon={<Megaphone aria-hidden="true" className="size-5" />}
                    label="Running campaigns"
                    value={String(summary.running_campaigns)}
                    detail="Campaigns currently sending or paused mid-run."
                  />
                </li>
                <li>
                  <MetricTile
                    href="/admin/whatsapp/inbox"
                    icon={<Inbox aria-hidden="true" className="size-5" />}
                    label="Unread messages"
                    value={String(summary.unread_total)}
                    detail={`${summary.window_open_total} conversations inside the service window.`}
                  />
                </li>
              </ul>

              <Card>
                <CardContent className="space-y-2 pt-5 text-sm text-ink-secondary">
                  <p>
                    Contacts, Templates, Campaigns, Inbox and Settings are available from the
                    WhatsApp workspace.
                  </p>
                  {healthQuery.isError ? (
                    <p className="text-danger">
                      Number health history could not be loaded. The overview still shows the latest
                      summary values.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
