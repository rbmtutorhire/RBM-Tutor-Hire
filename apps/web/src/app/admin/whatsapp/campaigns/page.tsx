'use client';

import type {
  WhatsappCampaign,
  WhatsappCampaignListQuery,
  WhatsappCampaignStatus,
} from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Copy, Download, Megaphone, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { CampaignNoteBadge, CampaignStatusPill } from '@/components/whatsapp/campaign-status';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api } from '@/lib/api-client';
import { whatsappAccountQueryKey, whatsappQueryKey } from '@/lib/whatsapp-query-keys';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

const statusOptions: Array<{ value: '' | WhatsappCampaignStatus; label: string }> = [
  { value: '', label: 'Any status' },
  { value: 'draft', label: 'Draft' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'running', label: 'Running' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Processed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Failed' },
];

const primaryActionClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover';
const outlineActionClass =
  'inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-subtle';

function formatDate(value: string | null): string {
  return value === null ? 'Not scheduled' : `${dateFormatter.format(new Date(value))} IST`;
}

function istStart(date: string): string | undefined {
  return date === '' ? undefined : new Date(`${date}T00:00:00+05:30`).toISOString();
}

function istEnd(date: string): string | undefined {
  return date === '' ? undefined : new Date(`${date}T23:59:59.999+05:30`).toISOString();
}

function attemptedCount(campaign: WhatsappCampaign): number {
  const { sent, delivered, read, failed } = campaign.totals;

  return sent + delivered + read + failed;
}

function percentOf(value: number, total: number): string {
  return total === 0 ? '—' : `${Math.round((value / total) * 100)}%`;
}

function deliveredPercent(campaign: WhatsappCampaign): string {
  return percentOf(campaign.totals.delivered + campaign.totals.read, attemptedCount(campaign));
}

function readPercent(campaign: WhatsappCampaign): string {
  return percentOf(campaign.totals.read, attemptedCount(campaign));
}

function repliedPercent(campaign: WhatsappCampaign): string {
  return percentOf(campaign.totals.replied, attemptedCount(campaign));
}

function timing(campaign: WhatsappCampaign): string | null {
  return campaign.scheduled_at ?? campaign.started_at ?? campaign.completed_at;
}

function safeCsvName(name: string): string {
  const safe = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${safe === '' ? 'campaign' : safe}-recipients.csv`;
}

function paginationItems(
  current: number,
  total: number,
): Array<number | 'start-ellipsis' | 'end-ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, 'end-ellipsis', total];
  }

  if (current >= total - 3) {
    return [1, 'start-ellipsis', total - 4, total - 3, total - 2, total - 1, total];
  }

  return [1, 'start-ellipsis', current - 1, current, current + 1, 'end-ellipsis', total];
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard !== undefined) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

function CampaignOpenLink({ campaign }: { campaign: WhatsappCampaign }) {
  return (
    <Link
      className={outlineActionClass}
      aria-label={`Open campaign ${campaign.name}`}
      href={`/admin/whatsapp/campaigns/${campaign.campaign_id}`}
    >
      Open
    </Link>
  );
}

export default function WhatsAppCampaignsPage() {
  const { success, error: notifyError } = useSnackbar();
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [status, setStatus] = useState<'' | WhatsappCampaignStatus>('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [scheduledFrom, setScheduledFrom] = useState('');
  const [scheduledTo, setScheduledTo] = useState('');
  const [page, setPage] = useState(1);
  const [exportingId, setExportingId] = useState<string | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchTerm(search.trim()), 300);

    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, status, createdFrom, createdTo, scheduledFrom, scheduledTo]);

  const createdRangeError = createdFrom !== '' && createdTo !== '' && createdFrom > createdTo;
  const scheduledRangeError =
    scheduledFrom !== '' && scheduledTo !== '' && scheduledFrom > scheduledTo;
  const dateRangeError = createdRangeError
    ? '"Created from" must be on or before "Created to".'
    : scheduledRangeError
      ? '"Scheduled from" must be on or before "Scheduled to".'
      : null;

  const query: WhatsappCampaignListQuery = {
    page,
    limit: 20,
    ...(status === '' ? {} : { status }),
    ...(searchTerm === '' ? {} : { q: searchTerm }),
    ...(createdRangeError || istStart(createdFrom) === undefined
      ? {}
      : { created_from: istStart(createdFrom) }),
    ...(createdRangeError || istEnd(createdTo) === undefined
      ? {}
      : { created_to: istEnd(createdTo) }),
    ...(scheduledRangeError || istStart(scheduledFrom) === undefined
      ? {}
      : { scheduled_from: istStart(scheduledFrom) }),
    ...(scheduledRangeError || istEnd(scheduledTo) === undefined
      ? {}
      : { scheduled_to: istEnd(scheduledTo) }),
  };

  const campaignsQuery = useQuery({
    queryKey: whatsappQueryKey('campaigns', query),
    queryFn: () => api.admin.whatsapp.campaigns.list(query),
    placeholderData: (previous) => previous,
  });

  const summaryQuery = useQuery({
    queryKey: whatsappAccountQueryKey('summary'),
    queryFn: api.admin.whatsapp.summary,
    refetchInterval: 60_000,
  });

  const { selectedAudience } = useWhatsappAccount();
  const summaryBlocked = summaryQuery.data?.is_send_blocked === true;
  const inactiveAudience = selectedAudience?.is_active === false;
  const blocked = summaryBlocked || inactiveAudience;
  const items = campaignsQuery.data?.items ?? [];
  const pagination = campaignsQuery.data?.pagination;
  const filtersActive =
    searchTerm !== '' ||
    status !== '' ||
    createdFrom !== '' ||
    createdTo !== '' ||
    scheduledFrom !== '' ||
    scheduledTo !== '';
  const usageLimited = items.some(
    (campaign) =>
      (campaign.status === 'paused' && campaign.paused_reason === 'usage_guard') ||
      (campaign.status === 'scheduled' && campaign.waiting_reason === 'usage_guard'),
  );

  function resetFilters(): void {
    setSearch('');
    setSearchTerm('');
    setStatus('');
    setCreatedFrom('');
    setCreatedTo('');
    setScheduledFrom('');
    setScheduledTo('');
  }

  async function copyCampaignId(campaign: WhatsappCampaign): Promise<void> {
    try {
      await copyText(campaign.campaign_id);
      success('Campaign ID copied', campaign.name);
    } catch {
      notifyError(
        'Campaign ID could not be copied',
        'Select and copy it from the campaign URL instead.',
      );
    }
  }

  async function exportCampaign(campaign: WhatsappCampaign): Promise<void> {
    setExportingId(campaign.campaign_id);

    try {
      const blob = await api.admin.whatsapp.campaigns.recipientsCsv(campaign.campaign_id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = safeCsvName(campaign.name);
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      success('Report downloaded', campaign.name);
    } catch {
      notifyError('Report could not be downloaded', 'Check your connection and try again.');
    } finally {
      setExportingId(null);
    }
  }

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold text-ink">Campaigns</h1>
              <p className="text-sm text-ink-secondary">
                Send an approved template to a contact audience and follow delivery and replies.
              </p>
            </div>
            {blocked ? (
              <Button type="button" className="min-h-11" disabled>
                <Plus aria-hidden="true" className="size-4" />
                New broadcast
              </Button>
            ) : (
              <Link className={primaryActionClass} href="/admin/whatsapp/campaigns/new">
                <Plus aria-hidden="true" className="size-4" />
                New broadcast
              </Link>
            )}
          </header>

          {summaryBlocked ? (
            <Alert variant="warning" title="New broadcasts are paused">
              <p className="flex items-start gap-2">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                The number quality is not GREEN. Running campaigns were paused and a new broadcast
                cannot start until quality returns. Sync number health from a campaign detail page
                or the overview.
              </p>
            </Alert>
          ) : null}

          {inactiveAudience ? (
            <Alert variant="warning" title="This audience is inactive">
              <p>
                Its campaigns and history stay available, but running campaigns are paused and new
                broadcasts are blocked until it is activated again in Settings → Audiences.
              </p>
            </Alert>
          ) : null}

          {usageLimited ? (
            <Alert variant="info" title="Daily limit reached">
              A broadcast paused at the daily limit resumes automatically after 00:00 IST. Scheduled
              broadcasts wait for daily headroom and start by themselves when it is safe.
            </Alert>
          ) : null}

          <Card>
            <CardContent className="space-y-4 pt-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div className="w-full lg:max-w-sm">
                  <label htmlFor="campaign-search" className="text-xs font-semibold text-ink-muted">
                    Search by campaign name
                  </label>
                  <div className="relative mt-1">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                    />
                    <Input
                      id="campaign-search"
                      className="pl-9"
                      type="search"
                      maxLength={100}
                      placeholder="Search campaign name"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 lg:justify-end">
                  {filtersActive ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11"
                      onClick={resetFilters}
                    >
                      Reset filters
                    </Button>
                  ) : null}
                  <span aria-live="polite" className="whitespace-nowrap text-xs text-ink-muted">
                    {pagination === undefined ? 'Loading...' : `${pagination.total} campaigns`}
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <div>
                  <label htmlFor="campaign-status" className="text-xs font-semibold text-ink-muted">
                    Status
                  </label>
                  <Select
                    id="campaign-status"
                    className="mt-1"
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as '' | WhatsappCampaignStatus)
                    }
                  >
                    {statusOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label
                    htmlFor="campaign-created-from"
                    className="text-xs font-semibold text-ink-muted"
                  >
                    Created from
                  </label>
                  <Input
                    id="campaign-created-from"
                    className="mt-1"
                    type="date"
                    value={createdFrom}
                    onChange={(event) => setCreatedFrom(event.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="campaign-created-to"
                    className="text-xs font-semibold text-ink-muted"
                  >
                    Created to
                  </label>
                  <Input
                    id="campaign-created-to"
                    className="mt-1"
                    type="date"
                    value={createdTo}
                    aria-invalid={createdRangeError ? true : undefined}
                    aria-describedby={createdRangeError ? 'campaign-date-range-error' : undefined}
                    onChange={(event) => setCreatedTo(event.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="campaign-scheduled-from"
                    className="text-xs font-semibold text-ink-muted"
                  >
                    Scheduled from
                  </label>
                  <Input
                    id="campaign-scheduled-from"
                    className="mt-1"
                    type="date"
                    value={scheduledFrom}
                    onChange={(event) => setScheduledFrom(event.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="campaign-scheduled-to"
                    className="text-xs font-semibold text-ink-muted"
                  >
                    Scheduled to
                  </label>
                  <Input
                    id="campaign-scheduled-to"
                    className="mt-1"
                    type="date"
                    value={scheduledTo}
                    aria-invalid={scheduledRangeError ? true : undefined}
                    aria-describedby={scheduledRangeError ? 'campaign-date-range-error' : undefined}
                    onChange={(event) => setScheduledTo(event.target.value)}
                  />
                </div>
                {dateRangeError === null ? null : (
                  <p
                    id="campaign-date-range-error"
                    role="alert"
                    className="text-sm font-semibold text-danger sm:col-span-2 xl:col-span-5"
                  >
                    {dateRangeError} The invalid range is ignored until it is fixed.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {campaignsQuery.isError ? (
            <Alert variant="error" title="Campaigns could not be loaded">
              <p>The list could not be refreshed. Check your connection and try again.</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={() => void campaignsQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : null}

          {campaignsQuery.isPending ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading campaigns">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-card bg-subtle" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
                <Megaphone aria-hidden="true" className="size-8 text-ink-muted" />
                <div className="space-y-1">
                  <p className="text-base font-semibold text-ink">
                    {filtersActive
                      ? 'No campaigns match this search or filters.'
                      : 'No broadcasts yet.'}
                  </p>
                  <p className="text-sm text-ink-secondary">
                    {filtersActive
                      ? 'Clear the search, reset the filters or widen the dates.'
                      : blocked
                        ? 'New broadcasts are paused until number quality returns to GREEN.'
                        : 'Create a broadcast, choose an approved template and send it to a contact audience.'}
                  </p>
                </div>
                {filtersActive ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={resetFilters}
                  >
                    Reset filters
                  </Button>
                ) : blocked ? null : (
                  <Link className={primaryActionClass} href="/admin/whatsapp/campaigns/new">
                    <Plus aria-hidden="true" className="size-4" />
                    New broadcast
                  </Link>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
                <table className="w-full min-w-[1180px] border-collapse text-left text-sm">
                  <thead className="border-b border-line bg-subtle/60 text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Name
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Template
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Attempted
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Delivered
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Read
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Replied
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Scheduled / started
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((campaign) => (
                      <tr
                        key={campaign.campaign_id}
                        className="border-b border-line align-top last:border-b-0"
                      >
                        <td className="px-4 py-3">
                          <Link
                            className="font-semibold text-ink hover:text-primary"
                            href={`/admin/whatsapp/campaigns/${campaign.campaign_id}`}
                          >
                            {campaign.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          <p>{campaign.template_name}</p>
                          <p className="text-xs text-ink-muted">{campaign.language}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <CampaignStatusPill campaign={campaign} />
                            <CampaignNoteBadge campaign={campaign} />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-secondary">
                          <p>{attemptedCount(campaign)}</p>
                          <p className="text-xs text-ink-muted">
                            of {campaign.audience_preview.total}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-secondary">
                          {deliveredPercent(campaign)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-secondary">
                          {readPercent(campaign)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-secondary">
                          {repliedPercent(campaign)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                          {formatDate(timing(campaign))}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-11 px-2 text-primary"
                              onClick={() => void copyCampaignId(campaign)}
                            >
                              <Copy aria-hidden="true" className="size-4" />
                              Copy ID
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-11 px-2"
                              loading={exportingId === campaign.campaign_id}
                              onClick={() => void exportCampaign(campaign)}
                            >
                              <Download aria-hidden="true" className="size-4" />
                              CSV
                            </Button>
                            <CampaignOpenLink campaign={campaign} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 lg:hidden">
                {items.map((campaign) => (
                  <Card key={campaign.campaign_id}>
                    <CardContent className="space-y-3 pt-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            className="break-words font-semibold text-ink hover:text-primary"
                            href={`/admin/whatsapp/campaigns/${campaign.campaign_id}`}
                          >
                            {campaign.name}
                          </Link>
                          <p className="text-xs text-ink-muted">
                            {campaign.template_name} · {campaign.language}
                          </p>
                        </div>
                        <CampaignStatusPill campaign={campaign} />
                      </div>

                      <CampaignNoteBadge campaign={campaign} />

                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Attempted
                          </dt>
                          <dd className="tabular-nums text-ink-secondary">
                            {attemptedCount(campaign)} of {campaign.audience_preview.total}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Delivered
                          </dt>
                          <dd className="tabular-nums text-ink-secondary">
                            {deliveredPercent(campaign)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Read
                          </dt>
                          <dd className="tabular-nums text-ink-secondary">
                            {readPercent(campaign)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Replied
                          </dt>
                          <dd className="tabular-nums text-ink-secondary">
                            {repliedPercent(campaign)}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Scheduled / started
                          </dt>
                          <dd className="text-ink-secondary">{formatDate(timing(campaign))}</dd>
                        </div>
                      </dl>

                      <div className="flex flex-wrap gap-2">
                        <CampaignOpenLink campaign={campaign} />
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => void copyCampaignId(campaign)}
                        >
                          <Copy aria-hidden="true" className="size-4" />
                          Copy ID
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          loading={exportingId === campaign.campaign_id}
                          onClick={() => void exportCampaign(campaign)}
                        >
                          <Download aria-hidden="true" className="size-4" />
                          Download report
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {pagination !== undefined && pagination.total_pages > 1 ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-ink-secondary">
                    Page {pagination.page} of {pagination.total_pages} · {pagination.total}{' '}
                    campaigns
                  </p>
                  <nav aria-label="Campaign pages" className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Previous
                    </Button>
                    {paginationItems(pagination.page, pagination.total_pages).map((item) =>
                      typeof item === 'number' ? (
                        <Button
                          key={item}
                          type="button"
                          variant={item === pagination.page ? 'secondary' : 'outline'}
                          size="sm"
                          className="min-h-11 min-w-11 px-0"
                          aria-label={`Go to page ${item}`}
                          aria-current={item === pagination.page ? 'page' : undefined}
                          onClick={() => setPage(item)}
                        >
                          {item}
                        </Button>
                      ) : (
                        <span key={item} aria-hidden="true" className="px-1 text-ink-muted">
                          …
                        </span>
                      ),
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={pagination.page >= pagination.total_pages}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </Button>
                  </nav>
                </div>
              ) : null}
            </>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
