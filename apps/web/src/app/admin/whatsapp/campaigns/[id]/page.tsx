'use client';

import type {
  WhatsappCampaignAction,
  WhatsappCampaignAudience,
  WhatsappRecipientStatus,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarClock,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { CampaignNoteBadge, CampaignStatusPill } from '@/components/whatsapp/campaign-status';
import { NumberHealthStrip } from '@/components/whatsapp/number-health-strip';
import { TemplateMessagePreview } from '@/components/whatsapp/template-message-preview';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { whatsappAccountQueryKey, whatsappQueryKey } from '@/lib/whatsapp-query-keys';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

const recipientStatuses: Array<{ value: '' | WhatsappRecipientStatus; label: string }> = [
  { value: '', label: 'Any status' },
  { value: 'queued', label: 'Queued' },
  { value: 'sent', label: 'Sent' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'read', label: 'Read' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'frequency_capped', label: 'Frequency capped' },
];

function formatDate(value: string | null): string {
  return value === null ? 'Not yet' : `${dateFormatter.format(new Date(value))} IST`;
}

function audienceDescription(audience: WhatsappCampaignAudience): string {
  switch (audience.type) {
    case 'all':
      return 'All contacts';
    case 'tag':
      return `Tag: ${audience.tag}`;
    case 'phones':
      return `${audience.phones.length} pasted number${audience.phones.length === 1 ? '' : 's'}`;
    case 'filter': {
      const parts = [audience.opt_in === true ? 'Opt-in contacts only' : 'All contacts'];
      const tags = audience.tags ?? [];

      if (tags.length > 0) {
        parts.push(`Tags: ${tags.join(', ')}`);
      }

      return parts.join(' · ');
    }
  }
}

function istDateTimeInput(date: Date): string {
  const shifted = new Date(date.getTime() + 330 * 60 * 1000);

  return shifted.toISOString().slice(0, 16);
}

function istInputToIso(value: string): string | undefined {
  if (value === '') {
    return undefined;
  }

  const date = new Date(`${value}:00+05:30`);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function nextScheduleDate(): string {
  return istDateTimeInput(new Date(Date.now() + 60 * 60 * 1000));
}

function recipientStatusStyle(status: string): string {
  if (status === 'delivered' || status === 'read') {
    return 'bg-success-soft text-success';
  }

  if (status === 'failed') {
    return 'bg-danger-soft text-danger';
  }

  if (status === 'cancelled' || status === 'frequency_capped') {
    return 'bg-warning-soft text-warning';
  }

  if (status === 'sent') {
    return 'bg-primary-soft text-primary';
  }

  return 'bg-subtle text-ink-secondary';
}

function actionSuccessTitle(action: WhatsappCampaignAction['action']): string {
  switch (action) {
    case 'start':
      return 'Campaign scheduled';
    case 'reschedule':
      return 'Campaign rescheduled';
    case 'unschedule':
      return 'Campaign moved to draft';
    case 'pause':
      return 'Campaign paused';
    case 'resume':
      return 'Campaign resumed';
    case 'cancel':
      return 'Campaign cancelled';
    case 'retry_failed':
      return 'Failed recipients re-queued';
  }
}

function actionErrorTitle(code: string): string {
  if (code === 'SEND_BLOCKED') {
    return 'Sending is paused';
  }

  if (code === 'DAILY_LIMIT_REACHED') {
    return 'Daily limit reached';
  }

  if (code === 'CAMPAIGN_RETRY_EXHAUSTED') {
    return 'Retry already used';
  }

  if (code === 'FREQUENCY_CAP_EXCEEDED') {
    return 'Marketing cap reached';
  }

  if (code === 'CAMPAIGN_INVALID_TRANSITION') {
    return 'Campaign state changed';
  }

  return 'Campaign action failed';
}

function safeCsvName(name: string): string {
  const safe = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${safe === '' ? 'campaign' : safe}-recipients.csv`;
}

export default function WhatsappCampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const campaignId = typeof params.id === 'string' ? params.id : '';
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const { audiences } = useWhatsappAccount();

  const [status, setStatus] = useState<'' | WhatsappRecipientStatus>('');
  const [repliedOnly, setRepliedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [scheduleAction, setScheduleAction] = useState<'start' | 'reschedule' | null>(null);
  const [scheduleAt, setScheduleAt] = useState(nextScheduleDate);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const scheduleFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (scheduleError !== null) {
      revealFirstError(scheduleFormRef.current);
    }
  }, [scheduleError]);
  const [actionError, setActionError] = useState<{ code: string; message: string } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [retryOpen, setRetryOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [status, repliedOnly]);

  const campaignQuery = useQuery({
    queryKey: whatsappQueryKey('campaign', campaignId),
    queryFn: () => api.admin.whatsapp.campaigns.get(campaignId),
    enabled: campaignId.length > 0,
    retry: false,
    refetchInterval: (query) =>
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      query.state.data?.status === 'running'
        ? 15_000
        : false,
    refetchIntervalInBackground: false,
  });

  const templateQuery = useQuery({
    queryKey: whatsappQueryKey('template', campaignQuery.data?.template_id),
    queryFn: () => {
      const templateId = campaignQuery.data?.template_id;

      if (templateId === undefined) {
        throw new Error('Campaign template is not available.');
      }

      return api.admin.whatsapp.templates.get(templateId);
    },
    enabled: campaignQuery.data !== undefined,
    retry: false,
  });

  const summaryQuery = useQuery({
    queryKey: whatsappAccountQueryKey('summary'),
    queryFn: api.admin.whatsapp.summary,
    refetchInterval: 60_000,
  });

  const healthQuery = useQuery({
    queryKey: whatsappAccountQueryKey('number-health'),
    queryFn: api.admin.whatsapp.numberHealth,
    refetchInterval: 60_000,
  });

  const syncHealth = useMutation({
    mutationFn: api.admin.whatsapp.syncNumberHealth,
    onSuccess: async (health) => {
      queryClient.setQueryData(whatsappAccountQueryKey('number-health'), health);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'campaign', campaignId] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'campaigns'] }),
      ]);
    },
  });

  const recipientsQuery = useQuery({
    queryKey: whatsappQueryKey(
      'campaign',
      campaignId,
      'recipients',
      status,
      repliedOnly,
      page,
    ),
    queryFn: () =>
      api.admin.whatsapp.campaigns.recipients(campaignId, {
        page,
        limit: 50,
        format: 'json',
        ...(status === '' ? {} : { status }),
        ...(repliedOnly ? { replied: true } : {}),
      }),
    enabled: campaignId.length > 0,
    placeholderData: (previous) => previous,
  });

  const actionMutation = useMutation({
    mutationFn: (action: WhatsappCampaignAction) =>
      api.admin.whatsapp.campaigns.action(campaignId, action),
    onSuccess: async (campaign, action) => {
      setActionError(null);
      setScheduleAction(null);
      success(actionSuccessTitle(action.action), `Status: ${campaign.status}.`);

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: whatsappQueryKey('campaign', campaignId),
        }),
        queryClient.invalidateQueries({
          queryKey: ['admin', 'whatsapp', 'campaign', campaignId, 'recipients'],
        }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'campaigns'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] }),
      ]);
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : 'UNKNOWN_ERROR';
      const message =
        error instanceof ApiError
          ? error.message
          : 'The campaign action could not be completed. Try again.';

      setActionError({ code, message });

      if (code === 'CAMPAIGN_RETRY_EXHAUSTED') {
        void queryClient.invalidateQueries({
          queryKey: whatsappQueryKey('campaign', campaignId),
        });
      }
    },
  });

  const campaign = campaignQuery.data;
  const campaignAudience = audiences.find(
    (audience) => audience.audience_id === campaign?.audience_id,
  );
  const audienceInactive = campaignAudience?.is_active === false;
  const notFound =
    campaignId.length === 0 ||
    (campaignQuery.error instanceof ApiError && campaignQuery.error.status === 404);
  const campaignErrorMessage =
    campaignQuery.error instanceof ApiError && !notFound
      ? campaignQuery.error.message
      : 'Check your connection and try again.';

  const totals = campaign?.totals;
  const processed =
    totals === undefined
      ? 0
      : totals.sent +
        totals.delivered +
        totals.read +
        totals.failed +
        totals.cancelled +
        totals.frequency_capped;
  const totalRecipients = processed + (totals?.queued ?? 0);
  const progress = totalRecipients === 0 ? 0 : Math.round((processed / totalRecipients) * 100);

  const canRetry =
    campaign !== undefined &&
    (campaign.status === 'running' ||
      campaign.status === 'paused' ||
      campaign.status === 'completed' ||
      campaign.status === 'failed') &&
    campaign.totals.failed > 0 &&
    campaign.retry_count === 0;

  function refetchAll(): void {
    void campaignQuery.refetch();
    void templateQuery.refetch();
    void recipientsQuery.refetch();
    void summaryQuery.refetch();
    void healthQuery.refetch();
  }

  function scrollToRecipients(): void {
    window.requestAnimationFrame(() => {
      document.getElementById('campaign-recipients')?.scrollIntoView({ block: 'start' });
    });
  }

  function filterByStatus(nextStatus: WhatsappRecipientStatus): void {
    setStatus(nextStatus);
    setRepliedOnly(false);
    scrollToRecipients();
  }

  function filterByReplied(): void {
    setStatus('');
    setRepliedOnly(true);
    scrollToRecipients();
  }

  function clearRecipientFilter(): void {
    setStatus('');
    setRepliedOnly(false);
  }

  function openSchedule(action: 'start' | 'reschedule'): void {
    setActionError(null);
    setScheduleError(null);
    setScheduleAt(
      action === 'reschedule' &&
        campaign?.scheduled_at !== null &&
        campaign?.scheduled_at !== undefined
        ? istDateTimeInput(new Date(campaign.scheduled_at))
        : nextScheduleDate(),
    );
    setScheduleAction(action);
  }

  function submitSchedule(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (scheduleAction === null || (scheduleAction === 'start' && audienceInactive)) {
      return;
    }

    const iso = istInputToIso(scheduleAt);

    if (iso === undefined) {
      setScheduleError('Choose a valid date and time.');
      return;
    }

    if (new Date(iso).getTime() <= Date.now()) {
      setScheduleError('Choose a time in the future.');
      return;
    }

    setScheduleError(null);
    actionMutation.mutate({ action: scheduleAction, scheduled_at: iso });
  }

  function startNow(): void {
    if (audienceInactive) {
      return;
    }

    setActionError(null);
    actionMutation.mutate({
      action: 'start',
      scheduled_at: new Date(Date.now() + 10_000).toISOString(),
    });
  }

  function runAction(
    action: Exclude<WhatsappCampaignAction['action'], 'start' | 'reschedule'>,
  ): void {
    if (audienceInactive && (action === 'resume' || action === 'retry_failed')) {
      return;
    }

    setActionError(null);

    switch (action) {
      case 'unschedule':
        actionMutation.mutate({ action });
        return;
      case 'pause':
        actionMutation.mutate({ action });
        return;
      case 'resume':
        actionMutation.mutate({ action });
        return;
      case 'cancel':
        setCancelOpen(true);
        return;
      case 'retry_failed':
        setRetryOpen(true);
        return;
    }
  }

  async function exportCsv(): Promise<void> {
    if (campaign === undefined) {
      return;
    }

    setExporting(true);
    setExportError(null);

    try {
      const blob = await api.admin.whatsapp.campaigns.recipientsCsv(campaignId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = safeCsvName(campaign.name);
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(
        error instanceof ApiError ? error.message : 'The CSV could not be exported. Try again.',
      );
    } finally {
      setExporting(false);
    }
  }

  const busy = actionMutation.isPending;
  const action = actionMutation.variables?.action;

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <Link
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-secondary hover:text-primary"
            href="/admin/whatsapp/campaigns"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Campaigns
          </Link>

          {campaignQuery.isPending ? <PageLoader label="Loading campaign" /> : null}

          {campaignQuery.isError || campaignId.length === 0 ? (
            <div className="space-y-4">
              <Alert
                variant={notFound ? 'warning' : 'error'}
                title={notFound ? 'Campaign not found' : 'Campaign could not be loaded'}
              >
                {notFound
                  ? 'This campaign may have been removed. Return to the list and refresh it.'
                  : campaignErrorMessage}
              </Alert>
              <div className="flex flex-wrap gap-2">
                <Link
                  className="inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
                  href="/admin/whatsapp/campaigns"
                >
                  Back to campaigns
                </Link>
                {notFound ? null : (
                  <Button
                    type="button"
                    className="min-h-11"
                    loading={campaignQuery.isFetching}
                    onClick={() => void campaignQuery.refetch()}
                  >
                    Try again
                  </Button>
                )}
              </div>
            </div>
          ) : null}

          {campaign === undefined ? null : (
            <>
              <header className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="break-words text-2xl font-semibold text-ink">{campaign.name}</h1>
                    <CampaignStatusPill campaign={campaign} />
                    <CampaignNoteBadge campaign={campaign} />
                  </div>
                  <p className="text-sm text-ink-secondary">
                    {campaign.template_name} · {campaign.language}
                  </p>
                  <p className="text-sm text-ink-muted">
                    Scheduled: {formatDate(campaign.scheduled_at)} · Started:{' '}
                    {formatDate(campaign.started_at)} · Completed:{' '}
                    {formatDate(campaign.completed_at)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {campaign.status === 'draft' ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy || audienceInactive}
                        onClick={() => openSchedule('start')}
                      >
                        <CalendarClock aria-hidden="true" className="size-4" />
                        Schedule
                      </Button>
                      <Button
                        type="button"
                        className="min-h-11"
                        loading={busy && action === 'start'}
                        disabled={busy || audienceInactive}
                        onClick={startNow}
                      >
                        <Send aria-hidden="true" className="size-4" />
                        Start now
                      </Button>
                    </>
                  ) : null}

                  {campaign.status === 'scheduled' ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => openSchedule('reschedule')}
                      >
                        <CalendarClock aria-hidden="true" className="size-4" />
                        Reschedule
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        loading={busy && action === 'unschedule'}
                        disabled={busy}
                        onClick={() => runAction('unschedule')}
                      >
                        Move to draft
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 text-danger hover:bg-danger-soft"
                        disabled={busy}
                        onClick={() => runAction('cancel')}
                      >
                        <XCircle aria-hidden="true" className="size-4" />
                        Cancel
                      </Button>
                    </>
                  ) : null}

                  {campaign.status === 'running' ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        loading={busy && action === 'pause'}
                        disabled={busy}
                        onClick={() => runAction('pause')}
                      >
                        <Pause aria-hidden="true" className="size-4" />
                        Pause
                      </Button>
                      {canRetry ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          loading={busy && action === 'retry_failed'}
                          disabled={busy || audienceInactive}
                          onClick={() => runAction('retry_failed')}
                        >
                          <RotateCcw aria-hidden="true" className="size-4" />
                          Retry failed
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 text-danger hover:bg-danger-soft"
                        disabled={busy}
                        onClick={() => runAction('cancel')}
                      >
                        <XCircle aria-hidden="true" className="size-4" />
                        Cancel
                      </Button>
                    </>
                  ) : null}

                  {campaign.status === 'paused' ? (
                    <>
                      <Button
                        type="button"
                        className="min-h-11"
                        loading={busy && action === 'resume'}
                        disabled={busy || audienceInactive}
                        onClick={() => runAction('resume')}
                      >
                        <Play aria-hidden="true" className="size-4" />
                        Resume
                      </Button>
                      {canRetry ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          loading={busy && action === 'retry_failed'}
                          disabled={busy || audienceInactive}
                          onClick={() => runAction('retry_failed')}
                        >
                          <RotateCcw aria-hidden="true" className="size-4" />
                          Retry failed
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 text-danger hover:bg-danger-soft"
                        disabled={busy}
                        onClick={() => runAction('cancel')}
                      >
                        <XCircle aria-hidden="true" className="size-4" />
                        Cancel
                      </Button>
                    </>
                  ) : null}

                  {(campaign.status === 'completed' || campaign.status === 'failed') &&
                  canRetry ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      loading={busy && action === 'retry_failed'}
                      disabled={busy || audienceInactive}
                      onClick={() => runAction('retry_failed')}
                    >
                      <RotateCcw aria-hidden="true" className="size-4" />
                      Retry failed
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11"
                    loading={campaignQuery.isFetching}
                    onClick={refetchAll}
                  >
                    <RefreshCw aria-hidden="true" className="size-4" />
                    Refresh
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    loading={exporting}
                    disabled={busy}
                    onClick={() => void exportCsv()}
                  >
                    <Download aria-hidden="true" className="size-4" />
                    Download report
                  </Button>
                </div>
              </header>

              {actionError === null ? null : (
                <Alert variant="error" title={actionErrorTitle(actionError.code)}>
                  <p>{actionError.message}</p>
                </Alert>
              )}

              {audienceInactive ? (
                <Alert variant="warning" title="This campaign's audience is inactive">
                  New sends are blocked for this audience. Pause, cancel, reschedule and history
                  remain available.
                </Alert>
              ) : null}

              {campaign.status === 'paused' && campaign.paused_reason === 'usage_guard' ? (
                <Alert variant="warning" title="Paused at the daily usage guard">
                  This campaign resumes automatically after 00:00 IST. Start and resume are refused
                  while usage is at or above 75% of the daily cap.
                </Alert>
              ) : null}

              {(campaign.status === 'running' ||
                campaign.status === 'paused' ||
                campaign.status === 'completed' ||
                campaign.status === 'failed') &&
              campaign.totals.failed > 0 &&
              campaign.retry_count > 0 ? (
                <Alert variant="info" title="Failed recipients already retried">
                  A campaign can be retried once. Review the recipient list for the final error
                  details.
                </Alert>
              ) : null}

              {campaign.status === 'completed' &&
              campaign.totals.sent > 0 &&
              campaign.totals.delivered + campaign.totals.read === 0 &&
              campaign.totals.failed === 0 ? (
                <Alert variant="warning" title="Delivery not confirmed">
                  {campaign.webhook_events_received ? (
                    <p>
                      Meta accepted {campaign.totals.sent} message
                      {campaign.totals.sent === 1 ? '' : 's'}, but has not reported Delivered or
                      Read yet. Check the recipient list and Meta&apos;s message log for the actual
                      status.
                    </p>
                  ) : (
                    <p>
                      Meta accepted {campaign.totals.sent} message
                      {campaign.totals.sent === 1 ? '' : 's'}, but no delivery status from Meta has
                      been recorded for this campaign yet. Delivered, Read and replies may be
                      missing until the webhook in{' '}
                      <Link className="font-semibold underline" href="/admin/whatsapp/settings">
                        Settings
                      </Link>{' '}
                      is connected.
                    </p>
                  )}
                </Alert>
              ) : null}

              {summaryQuery.data === undefined ? null : (
                <NumberHealthStrip
                  summary={summaryQuery.data}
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
              )}

              {scheduleAction === null ? null : (
                <Card>
                  <CardHeader>
                    <h2 className="text-base font-semibold text-ink">
                      {scheduleAction === 'reschedule'
                        ? 'Reschedule campaign'
                        : 'Schedule campaign'}
                    </h2>
                  </CardHeader>
                  <CardContent>
                    <form
                      ref={scheduleFormRef}
                      className="space-y-4"
                      onSubmit={submitSchedule}
                      noValidate
                    >
                      <FormField
                        id="campaign-reschedule-at"
                        label="Send at (IST)"
                        error={scheduleError ?? undefined}
                      >
                        <Input
                          type="datetime-local"
                          value={scheduleAt}
                          min={istDateTimeInput(new Date())}
                          onChange={(event) => setScheduleAt(event.target.value)}
                        />
                      </FormField>
                      <div className="flex flex-wrap gap-2">
                          <Button
                            type="submit"
                            className="min-h-11"
                            loading={busy && action === scheduleAction}
                            disabled={
                              busy ||
                              (scheduleAction === 'start' && audienceInactive)
                            }
                          >
                          <CalendarClock aria-hidden="true" className="size-4" />
                          {scheduleAction === 'reschedule' ? 'Reschedule' : 'Schedule'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          disabled={busy}
                          onClick={() => {
                            setScheduleAction(null);
                            setScheduleError(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {[
                  { label: 'Sent', value: campaign.totals.sent, filter: 'sent' as const },
                  {
                    label: 'Delivered',
                    value: campaign.totals.delivered,
                    filter: 'delivered' as const,
                  },
                  { label: 'Read', value: campaign.totals.read, filter: 'read' as const },
                  { label: 'Failed', value: campaign.totals.failed, filter: 'failed' as const },
                  { label: 'Replied', value: campaign.totals.replied, filter: 'replied' as const },
                ].map((item) => {
                  const active = item.filter === 'replied' ? repliedOnly : status === item.filter;

                  return (
                    <button
                      key={item.label}
                      type="button"
                      className="min-h-11 rounded-card text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      aria-pressed={active}
                      aria-label={`Show ${item.label.toLowerCase()} recipients`}
                      onClick={() =>
                        item.filter === 'replied' ? filterByReplied() : filterByStatus(item.filter)
                      }
                    >
                      <Card
                        className={`h-full transition-colors hover:border-line-strong ${
                          active ? 'border-primary bg-primary-soft' : ''
                        }`}
                      >
                        <CardContent className="pt-5">
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            {item.label}
                          </p>
                          <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                            {item.value}
                          </p>
                          <p className="mt-2 text-xs font-semibold text-primary">
                            {active ? 'Showing recipients' : 'Show recipients'}
                          </p>
                        </CardContent>
                      </Card>
                    </button>
                  );
                })}
              </div>

              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Audience</h2>
                  <p className="text-sm text-ink-secondary">
                    Snapshot taken when the broadcast was created.
                  </p>
                </CardHeader>
                <CardContent className="space-y-3 pt-5">
                  <p className="text-sm font-semibold text-ink">
                    {audienceDescription(campaign.audience)}
                  </p>
                  <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    {[
                      { label: 'Matched', value: campaign.audience_preview.total },
                      {
                        label: 'Suppressed',
                        value: campaign.audience_preview.suppressed_excluded,
                      },
                      {
                        label: 'Frequency capped',
                        value: campaign.audience_preview.frequency_capped,
                      },
                      {
                        label: 'Ignored prior sends',
                        value: campaign.audience_preview.ignored_excluded,
                      },
                      {
                        label: 'Without opt-in',
                        value: campaign.audience_preview.non_opt_in,
                      },
                    ].map((item) => (
                      <div key={item.label} className="rounded-card border border-line p-3">
                        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          {item.label}
                        </dt>
                        <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">
                          {item.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-xs text-ink-muted">
                    {campaign.include_non_opt_in
                      ? campaign.audience_preview.non_opt_in > 0
                        ? `Includes ${campaign.audience_preview.non_opt_in} contact${
                            campaign.audience_preview.non_opt_in === 1 ? '' : 's'
                          } without opt-in after acknowledgement.`
                        : 'Includes contacts without opt-in when the acknowledgement is set; none matched this audience.'
                      : 'Contacts without opt-in were excluded from this broadcast.'}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Template preview</h2>
                  <p className="text-sm text-ink-secondary">
                    Loaded from {campaign.template_name} ({campaign.language}). Variables appear as
                    placeholders.
                  </p>
                </CardHeader>
                <CardContent className="space-y-3 pt-5">
                  {templateQuery.isError ? (
                    <Alert variant="warning" title="Template preview unavailable">
                      <p>
                        The saved template could not be loaded. The campaign totals are unaffected.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 min-h-11"
                        onClick={() => void templateQuery.refetch()}
                      >
                        Try again
                      </Button>
                    </Alert>
                  ) : templateQuery.isPending && campaignQuery.data !== undefined ? (
                    <div
                      className="h-56 animate-pulse rounded-card bg-subtle"
                      aria-busy="true"
                      aria-label="Loading template preview"
                    />
                  ) : templateQuery.data === undefined ? null : (
                    <TemplateMessagePreview template={templateQuery.data} />
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-2 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-ink">Progress</h2>
                    <p className="text-sm text-ink-secondary">
                      {campaign.totals.queued} queued of {totalRecipients} recipients
                    </p>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-subtle"
                    role="progressbar"
                    aria-label="Campaign delivery progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="text-xs text-ink-muted">{progress}% of recipients processed.</p>
                </CardContent>
              </Card>

              <Card id="campaign-recipients" className="scroll-mt-20">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h2 className="text-base font-semibold text-ink">Recipients</h2>
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label
                        htmlFor="campaign-recipient-status"
                        className="text-xs font-semibold text-ink-muted"
                      >
                        Status
                      </label>
                      <Select
                        id="campaign-recipient-status"
                        className="mt-1 sm:w-48"
                        value={status}
                        onChange={(event) => {
                          setStatus(event.target.value as '' | WhatsappRecipientStatus);
                          setRepliedOnly(false);
                        }}
                      >
                        {recipientStatuses.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      loading={exporting}
                      onClick={() => void exportCsv()}
                    >
                      <Download aria-hidden="true" className="size-4" />
                      Export CSV
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-5">
                  {status === '' && !repliedOnly ? null : (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="inline-flex min-h-8 items-center rounded-full bg-primary-soft px-3 font-semibold capitalize text-primary">
                        {repliedOnly ? 'Replied only' : status.replaceAll('_', ' ')}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11"
                        onClick={clearRecipientFilter}
                      >
                        Clear filter
                      </Button>
                    </div>
                  )}

                  {exportError === null ? null : (
                    <Alert variant="error" title="CSV could not be exported">
                      <p>{exportError}</p>
                    </Alert>
                  )}

                  {recipientsQuery.isError ? (
                    <Alert variant="error" title="Recipients could not be loaded">
                      <p>Check your connection and try again.</p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 min-h-11"
                        onClick={() => void recipientsQuery.refetch()}
                      >
                        Retry
                      </Button>
                    </Alert>
                  ) : recipientsQuery.isPending ? (
                    <div className="space-y-2" aria-busy="true">
                      {Array.from({ length: 5 }, (_, index) => (
                        <div key={index} className="h-14 animate-pulse rounded-card bg-subtle" />
                      ))}
                    </div>
                  ) : (recipientsQuery.data?.items ?? []).length === 0 ? (
                    <p className="py-8 text-center text-sm text-ink-muted">
                      No recipients match this filter.
                    </p>
                  ) : (
                    <>
                      <div className="hidden overflow-x-auto rounded-card border border-line lg:block">
                        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                          <thead className="border-b border-line bg-subtle/60 text-xs uppercase tracking-wide text-ink-muted">
                            <tr>
                              <th scope="col" className="px-4 py-3">
                                Phone
                              </th>
                              <th scope="col" className="px-4 py-3">
                                Status
                              </th>
                              <th scope="col" className="px-4 py-3">
                                Replied
                              </th>
                              <th scope="col" className="px-4 py-3">
                                Error
                              </th>
                              <th scope="col" className="px-4 py-3">
                                Sent at
                              </th>
                              <th scope="col" className="px-4 py-3">
                                Updated
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(recipientsQuery.data?.items ?? []).map((recipient) => (
                              <tr
                                key={recipient.recipient_id}
                                className="border-b border-line align-top last:border-b-0"
                              >
                                <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">
                                  {recipient.phone_e164}
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${recipientStatusStyle(recipient.status)}`}
                                  >
                                    {recipient.status.replaceAll('_', ' ')}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-ink-secondary">
                                  {recipient.replied ? 'Yes' : 'No'}
                                </td>
                                <td className="max-w-64 px-4 py-3 text-ink-secondary">
                                  {recipient.error_code === null ? (
                                    '—'
                                  ) : (
                                    <>
                                      <p className="font-medium text-danger">
                                        {recipient.error_code}
                                      </p>
                                      {recipient.error_message === null ? null : (
                                        <p className="text-xs">{recipient.error_message}</p>
                                      )}
                                    </>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                                  {formatDate(recipient.sent_at)}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                                  {formatDate(recipient.status_at)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="space-y-2 lg:hidden">
                        {(recipientsQuery.data?.items ?? []).map((recipient) => (
                          <div
                            key={recipient.recipient_id}
                            className="rounded-card border border-line p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-ink">{recipient.phone_e164}</p>
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${recipientStatusStyle(recipient.status)}`}
                              >
                                {recipient.status.replaceAll('_', ' ')}
                              </span>
                            </div>
                            <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                              <div>
                                <dt className="font-semibold text-ink-muted">Replied</dt>
                                <dd className="text-ink-secondary">
                                  {recipient.replied ? 'Yes' : 'No'}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-semibold text-ink-muted">Sent at</dt>
                                <dd className="text-ink-secondary">
                                  {formatDate(recipient.sent_at)}
                                </dd>
                              </div>
                              {recipient.error_code === null ? null : (
                                <div className="col-span-2">
                                  <dt className="font-semibold text-ink-muted">Error</dt>
                                  <dd className="text-danger">
                                    {recipient.error_code}
                                    {recipient.error_message === null
                                      ? ''
                                      : `: ${recipient.error_message}`}
                                  </dd>
                                </div>
                              )}
                            </dl>
                          </div>
                        ))}
                      </div>

                      {recipientsQuery.data !== undefined &&
                      recipientsQuery.data.pagination.total_pages > 1 ? (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm text-ink-secondary">
                            Page {recipientsQuery.data.pagination.page} of{' '}
                            {recipientsQuery.data.pagination.total_pages}
                          </p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11"
                              disabled={recipientsQuery.data.pagination.page <= 1}
                              onClick={() => setPage((current) => Math.max(1, current - 1))}
                            >
                              Previous
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11"
                              disabled={
                                recipientsQuery.data.pagination.page >=
                                recipientsQuery.data.pagination.total_pages
                              }
                              onClick={() => setPage((current) => current + 1)}
                            >
                              Next
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          <ConfirmDialog
            open={retryOpen}
            title="Retry failed recipients?"
            description={
              campaign?.status === 'completed' || campaign?.status === 'failed'
                ? 'Failed recipients are re-queued once and the campaign returns to running. Recipients that already received the message are not sent again.'
                : 'Failed recipients are re-queued once. Recipients that already received the message are not sent again.'
            }
            confirmLabel="Retry failed"
            cancelLabel="Keep as is"
            loading={busy && action === 'retry_failed'}
            onConfirm={() => {
              setRetryOpen(false);

              if (!audienceInactive) {
                actionMutation.mutate({ action: 'retry_failed' });
              }
            }}
            onCancel={() => setRetryOpen(false)}
          />

          <ConfirmDialog
            open={cancelOpen}
            title="Cancel this campaign?"
            description="Queued recipients will be marked cancelled. Messages already sent cannot be recalled."
            confirmLabel="Cancel campaign"
            cancelLabel="Keep campaign"
            tone="danger"
            loading={busy && action === 'cancel'}
            onConfirm={() => {
              setCancelOpen(false);
              actionMutation.mutate({ action: 'cancel' });
            }}
            onCancel={() => setCancelOpen(false)}
          />
        </div>
      </AppShell>
    </RoleGuard>
  );
}
