'use client';

import type {
  AdminNotification,
  NotificationChannel,
  NotificationRole,
  NotificationStatus,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError } from '@/lib/api-client';

const pageSize = 50;

const statuses: readonly NotificationStatus[] = [
  'failed',
  'cancelled',
  'pending',
  'sent',
  'delivered',
];

const channels: readonly NotificationChannel[] = ['email', 'in_app', 'whatsapp'];
const roles: readonly NotificationRole[] = ['admin', 'teacher', 'school'];

const channelLabels: Record<NotificationChannel, string> = {
  email: 'Email',
  in_app: 'In-app',
  whatsapp: 'WhatsApp',
};

const roleLabels: Record<NotificationRole, string> = {
  admin: 'Admin',
  teacher: 'Teacher',
  school: 'School',
};

function statusTone(status: NotificationStatus): string {
  if (status === 'failed') {
    return 'bg-danger-soft text-danger';
  }

  if (status === 'cancelled') {
    return 'bg-warning-soft text-warning';
  }

  if (status === 'sent' || status === 'delivered') {
    return 'bg-success-soft text-success';
  }

  return 'bg-primary-soft text-primary';
}

function formatTimestamp(value: string | null): string {
  if (value === null) {
    return '—';
  }

  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function retryErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'This notification could not be queued for retry.';
}

function RetryAction({
  notification,
  retrying,
  disabled,
  error,
  onRetry,
}: {
  notification: AdminNotification;
  retrying: boolean;
  disabled: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  if (!notification.can_retry) {
    return <span className="text-xs text-ink-muted">Read-only</span>;
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        loading={retrying}
        disabled={disabled}
        leadingIcon={<RotateCcw aria-hidden="true" className="size-4" />}
        onClick={onRetry}
      >
        Retry email
      </Button>
      {error === null ? null : (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export default function NotificationDeliveriesPage() {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [status, setStatus] = useState<NotificationStatus | ''>('failed');
  const [channel, setChannel] = useState<NotificationChannel | ''>('');
  const [role, setRole] = useState<NotificationRole | ''>('');
  const [templateKey, setTemplateKey] = useState('');
  const [page, setPage] = useState(1);
  const [retryError, setRetryError] = useState<{ id: string; message: string } | null>(null);

  const templatesQuery = useQuery({
    queryKey: ['admin', 'notification-templates', 'filter-options'],
    queryFn: () => api.admin.notifications.listTemplates({ page: 1, limit: 200 }),
  });

  const templateOptions = useMemo(() => {
    const keys = new Set<string>();

    for (const item of templatesQuery.data?.items ?? []) {
      keys.add(item.key);
    }

    return [
      { value: '', label: 'All templates' },
      ...[...keys].sort((left, right) => left.localeCompare(right)).map((key) => ({
        value: key,
        label: key,
      })),
    ];
  }, [templatesQuery.data]);

  const listQuery = useQuery({
    queryKey: ['admin', 'notifications', { status, channel, role, templateKey, page }],
    queryFn: () =>
      api.admin.notifications.list({
        ...(status === '' ? {} : { status }),
        ...(channel === '' ? {} : { channel }),
        ...(role === '' ? {} : { role }),
        ...(templateKey === '' ? {} : { template_key: templateKey }),
        page,
        limit: pageSize,
      }),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api.admin.notifications.retry(id),
    onSuccess: () => {
      setRetryError(null);
      success('Notification queued for retry.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
    onError: (error, id) => {
      setRetryError({ id, message: retryErrorMessage(error) });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] });
    },
  });

  const activeFilterCount =
    Number(status !== '') +
    Number(channel !== '') +
    Number(role !== '') +
    Number(templateKey !== '');
  const hasAnyFilter =
    status !== '' || channel !== '' || role !== '' || templateKey !== '';
  const retryingId = retryMutation.isPending ? retryMutation.variables : null;

  function clearFilters(): void {
    setStatus('');
    setChannel('');
    setRole('');
    setTemplateKey('');
    setPage(1);
    setRetryError(null);
  }

  const items = listQuery.data?.items ?? [];
  const pagination = listQuery.data?.pagination;
  const emptyMessage =
    status === 'failed'
      ? 'No failed notifications.'
      : 'No notifications match these filters.';

  function renderAction(notification: AdminNotification): ReactNode {
    return (
      <RetryAction
        notification={notification}
        retrying={retryingId === notification.id}
        disabled={retryMutation.isPending}
        error={retryError?.id === notification.id ? retryError.message : null}
        onRetry={() => {
          setRetryError(null);
          retryMutation.mutate(notification.id);
        }}
      />
    );
  }

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Notifications
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-ink">Delivery failures</h1>
              <p className="max-w-3xl text-sm text-ink-secondary">
                Redacted delivery log. Recipient addresses, payloads, template bodies and provider
                bodies are never displayed. Only eligible failed or cancelled email rows can be
                retried.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              loading={listQuery.isFetching}
              leadingIcon={<RefreshCw aria-hidden="true" className="size-4" />}
              onClick={() => void listQuery.refetch()}
            >
              Refresh
            </Button>
          </div>

          <FilterPanel
            activeCount={activeFilterCount}
            onClear={clearFilters}
            title="Delivery filters"
            description="Filters apply to the server query."
          >
            <FormField id="notification-filter-status" label="Status">
              <Select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as NotificationStatus | '');
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {statuses.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="notification-filter-channel" label="Channel">
              <Select
                value={channel}
                onChange={(event) => {
                  setChannel(event.target.value as NotificationChannel | '');
                  setPage(1);
                }}
              >
                <option value="">All channels</option>
                {channels.map((item) => (
                  <option key={item} value={item}>
                    {channelLabels[item]}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField id="notification-filter-role" label="Recipient role">
              <Select
                value={role}
                onChange={(event) => {
                  setRole(event.target.value as NotificationRole | '');
                  setPage(1);
                }}
              >
                <option value="">All roles</option>
                {roles.map((item) => (
                  <option key={item} value={item}>
                    {roleLabels[item]}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="notification-filter-template"
              label="Template key"
              hint={
                templatesQuery.isError
                  ? 'Template options could not be loaded; showing the all-templates option.'
                  : 'Search the template registry by key.'
              }
            >
              <SearchableSelect
                id="notification-filter-template"
                value={templateKey}
                options={templateOptions}
                onChange={(value) => {
                  setTemplateKey(value);
                  setPage(1);
                }}
                placeholder="All templates"
                searchPlaceholder="Search template keys"
                emptyMessage="No matching template keys."
              />
            </FormField>
          </FilterPanel>

          {listQuery.isPending ? (
            <div className="flex min-h-48 items-center justify-center">
              <Spinner className="size-6" />
              <span className="sr-only">Loading notification deliveries</span>
            </div>
          ) : listQuery.isError ? (
            <Alert variant="error" title="Delivery log could not be loaded">
              <p>{listQuery.error.message}</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={() => void listQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm font-medium text-ink">{emptyMessage}</p>
                {hasAnyFilter ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-4 xl:hidden">
                {items.map((notification) => (
                  <Card key={notification.id}>
                    <CardContent className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="font-mono text-sm font-semibold text-ink break-all">
                            {notification.id}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {notification.template_key ?? 'Ad hoc'}
                          </p>
                        </div>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(notification.status)}`}
                        >
                          {notification.status}
                        </span>
                      </div>

                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="font-semibold text-ink">User</dt>
                          <dd className="font-mono text-xs text-ink-secondary break-all">
                            {notification.user_id ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-ink">Role</dt>
                          <dd className="text-ink-secondary">
                            {notification.role === null
                              ? 'Unknown'
                              : roleLabels[notification.role]}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-ink">Channel</dt>
                          <dd className="text-ink-secondary">
                            {channelLabels[notification.channel]}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-ink">Attempts</dt>
                          <dd className="text-ink-secondary">{notification.attempts}</dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-ink">Created</dt>
                          <dd className="text-ink-secondary">
                            {formatTimestamp(notification.created_at)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-ink">Sent</dt>
                          <dd className="text-ink-secondary">
                            {formatTimestamp(notification.sent_at)}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="font-semibold text-ink">Error</dt>
                          <dd className="text-ink-secondary break-words">
                            {notification.error_message ?? '—'}
                          </dd>
                        </div>
                      </dl>

                      {renderAction(notification)}
                    </CardContent>
                  </Card>
                ))}
              </div>

              <Card className="hidden xl:block">
                <CardHeader>
                  <p className="text-sm text-ink-secondary">
                    Showing {items.length} of {pagination?.total ?? items.length} deliveries
                  </p>
                </CardHeader>
                <CardContent className="overflow-x-auto p-0 pt-4">
                  <table className="w-full min-w-[1180px] text-left text-sm">
                    <thead className="border-y border-line bg-subtle text-xs uppercase tracking-wide text-ink-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          ID
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          User
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Role
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Template
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Channel
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Status
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Attempts
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Error
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Created
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Sent
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {items.map((notification) => (
                        <tr key={notification.id} className="align-top">
                          <td className="px-4 py-3 font-mono text-xs text-ink" title={notification.id}>
                            {shortId(notification.id)}
                          </td>
                          <td
                            className="px-4 py-3 font-mono text-xs text-ink-secondary"
                            title={notification.user_id ?? undefined}
                          >
                            {notification.user_id === null
                              ? '—'
                              : shortId(notification.user_id)}
                          </td>
                          <td className="px-4 py-3 text-ink-secondary">
                            {notification.role === null
                              ? 'Unknown'
                              : roleLabels[notification.role]}
                          </td>
                          <td className="px-4 py-3 text-ink-secondary">
                            {notification.template_key ?? 'Ad hoc'}
                          </td>
                          <td className="px-4 py-3 text-ink-secondary">
                            {channelLabels[notification.channel]}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(notification.status)}`}
                            >
                              {notification.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-ink-secondary">
                            {notification.attempts}
                          </td>
                          <td className="max-w-60 px-4 py-3 text-ink-secondary break-words">
                            {notification.error_message ?? '—'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                            {formatTimestamp(notification.created_at)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                            {formatTimestamp(notification.sent_at)}
                          </td>
                          <td className="px-4 py-3">{renderAction(notification)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-secondary">
                  Page {pagination?.page ?? page} of {Math.max(1, pagination?.total_pages ?? 1)}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={page <= 1 || listQuery.isFetching}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={
                      pagination === undefined ||
                      page >= pagination.total_pages ||
                      listQuery.isFetching
                    }
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
