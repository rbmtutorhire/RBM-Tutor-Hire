'use client';

import {
  notificationTypeCatalog,
  type AdminNotificationTemplate,
  type AdminNotificationTemplateListQuery,
  type NotificationApprovalStatus,
  type NotificationChannel,
} from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api-client';

const pageSize = 50;

const approvalStatuses: readonly NotificationApprovalStatus[] = [
  'draft',
  'pending',
  'approved',
  'rejected',
  'not_required',
];

const channels: readonly NotificationChannel[] = ['email', 'in_app', 'whatsapp'];

const statusTabs: ReadonlyArray<{ value: NotificationApprovalStatus | ''; label: string }> = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'not_required', label: 'Not required' },
];

const channelLabels: Record<NotificationChannel, string> = {
  email: 'Email',
  in_app: 'In-app',
  whatsapp: 'WhatsApp',
};

const statusLabels: Record<NotificationApprovalStatus, string> = {
  draft: 'Draft',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  not_required: 'Not required',
};

const statusStyles: Record<NotificationApprovalStatus, string> = {
  draft: 'bg-subtle text-ink-secondary',
  pending: 'bg-warning-soft text-warning',
  approved: 'bg-success-soft text-success',
  rejected: 'bg-danger-soft text-danger',
  not_required: 'bg-primary-soft text-primary',
};

const channelStyles: Record<NotificationChannel, string> = {
  email: 'bg-info-soft text-info',
  in_app: 'bg-primary-soft text-primary',
  whatsapp: 'bg-success-soft text-success',
};

const templateKeyLabels = new Map<string, string>(
  notificationTypeCatalog.map((entry) => [entry.key, entry.label]),
);

const templateKeyOptions = [
  { value: '', label: 'All notification types' },
  ...[...notificationTypeCatalog]
    .sort((left, right) => left.label.localeCompare(right.label))
    .map((entry) => ({
      value: entry.key,
      label: `${entry.label} (${entry.key})`,
    })),
];

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

function formatTimestamp(value: string | null): string {
  return value === null ? 'Not yet' : dateFormatter.format(new Date(value));
}

function StatusPill({ status }: { status: NotificationApprovalStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status]}`}
    >
      {statusLabels[status]}
    </span>
  );
}

function TemplateCard({ template }: { template: AdminNotificationTemplate }) {
  const router = useRouter();

  return (
    <Card>
      <CardContent className="flex h-full flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${channelStyles[template.channel]}`}
              >
                {channelLabels[template.channel]}
              </span>
              <StatusPill status={template.approval_status} />
              <span
                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                  template.is_active
                    ? 'bg-success-soft text-success'
                    : 'bg-subtle text-ink-muted'
                }`}
              >
                {template.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <h2 className="text-base font-semibold text-ink">
              {templateKeyLabels.get(template.key) ?? template.key}
            </h2>
            <p className="break-all font-mono text-xs text-ink-muted">{template.key}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0"
            leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
            onClick={() => router.push(`/admin/templates/${template.id}/edit`)}
          >
            Edit
          </Button>
        </div>

        {template.subject === null ? null : (
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Subject</p>
            <p className="break-words text-sm text-ink">{template.subject}</p>
          </div>
        )}

        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Body</p>
          <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm text-ink-secondary">
            {template.body}
          </p>
        </div>

        {template.approval_status === 'rejected' && template.rejection_reason !== null ? (
          <Alert variant="error" title="Rejection reason">
            <p className="break-words">{template.rejection_reason}</p>
          </Alert>
        ) : null}

        <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm">
          <div>
            <dt className="text-xs font-semibold text-ink-muted">Provider</dt>
            <dd className="break-words text-ink-secondary">
              {template.provider}
              {template.provider_ref === null ? null : ` / ${template.provider_ref}`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink-muted">Reviewed</dt>
            <dd className="text-ink-secondary">{formatTimestamp(template.reviewed_at)}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export default function NotificationTemplatesPage() {
  const router = useRouter();
  const [status, setStatus] = useState<NotificationApprovalStatus | ''>('');
  const [channel, setChannel] = useState<NotificationChannel | ''>('');
  const [key, setKey] = useState('');
  const [page, setPage] = useState(1);

  const query: AdminNotificationTemplateListQuery = {
    page,
    limit: pageSize,
    ...(status === '' ? {} : { approval_status: status }),
    ...(channel === '' ? {} : { channel }),
    ...(key === '' ? {} : { key }),
  };

  const listQuery = useQuery({
    queryKey: ['admin', 'notification-templates', 'list', query],
    queryFn: () => api.admin.notifications.listTemplates(query),
    placeholderData: (previous) => previous,
  });

  const activeFilterCount = Number(status !== '') + Number(channel !== '') + Number(key !== '');
  const hasAnyFilter = activeFilterCount > 0;
  const items = listQuery.data?.items ?? [];
  const pagination = listQuery.data?.pagination;
  const totalPages = Math.max(pagination?.total_pages ?? 1, 1);

  function clearFilters(): void {
    setStatus('');
    setChannel('');
    setKey('');
    setPage(1);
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
              <h1 className="text-2xl font-bold tracking-tight text-ink">Templates</h1>
              <p className="max-w-3xl text-sm text-ink-secondary">
                Manage the message content and approval state used by Email, In-app and WhatsApp
                notifications. Templates cannot be deleted; deactivate a template to stop future
                sends while keeping delivery history.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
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
              <Button
                type="button"
                className="min-h-11"
                leadingIcon={<Plus aria-hidden="true" className="size-4" />}
                onClick={() => router.push('/admin/templates/new')}
              >
                New template
              </Button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter templates by approval status"
            className="flex flex-wrap gap-2"
          >
            {statusTabs.map((tab) => {
              const selected = status === tab.value;

              return (
                <button
                  key={tab.value === '' ? 'all' : tab.value}
                  type="button"
                  aria-pressed={selected}
                  className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-primary bg-primary text-ink-inverse'
                      : 'border-line bg-surface text-ink-secondary hover:bg-subtle'
                  }`}
                  onClick={() => {
                    setStatus(tab.value);
                    setPage(1);
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <FilterPanel
            activeCount={activeFilterCount}
            onClear={clearFilters}
            title="Template filters"
            description="Filters apply to the server query."
          >
            <FormField id="template-filter-key" label="Notification type">
              <SearchableSelect
                id="template-filter-key"
                value={key}
                options={templateKeyOptions}
                onChange={(value) => {
                  setKey(value);
                  setPage(1);
                }}
                placeholder="All notification types"
                searchPlaceholder="Search notification types"
                emptyMessage="No matching notification types."
              />
            </FormField>

            <FormField id="template-filter-channel" label="Channel">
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
          </FilterPanel>

          {listQuery.isPending ? (
            <div className="flex min-h-48 items-center justify-center gap-3">
              <Spinner className="size-6" />
              <span className="text-sm text-ink-secondary">Loading notification templates</span>
            </div>
          ) : listQuery.isError ? (
            <Alert variant="error" title="Notification templates could not be loaded">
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
                <p className="text-sm font-medium text-ink">
                  {hasAnyFilter
                    ? 'No templates match these filters.'
                    : 'No notification templates yet.'}
                </p>
                <p className="max-w-md text-sm text-ink-secondary">
                  {hasAnyFilter
                    ? 'Reset the filters or choose a broader status tab.'
                    : 'Create a template for a notification type and channel to configure future sends.'}
                </p>
                {hasAnyFilter ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className="min-h-11"
                    leadingIcon={<Plus aria-hidden="true" className="size-4" />}
                    onClick={() => router.push('/admin/templates/new')}
                  >
                    New template
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {items.map((template) => (
                  <TemplateCard key={template.id} template={template} />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-secondary">
                  Showing page {pagination?.page ?? page} of {totalPages} ({pagination?.total ?? 0}{' '}
                  templates)
                </p>
                <div className="flex flex-wrap gap-2">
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
                    disabled={page >= totalPages || listQuery.isFetching}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}

          <p className="text-xs text-ink-muted">
            Approval labels: {approvalStatuses.map((item) => statusLabels[item]).join(', ')}. New
            WhatsApp templates start as Draft; Email and In-app templates are Not required.
          </p>
        </div>
      </AppShell>
    </RoleGuard>
  );
}
