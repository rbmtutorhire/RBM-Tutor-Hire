'use client';

import type {
  AdminAuditCategory,
  AdminAuditLogDetail,
  AdminAuditLogListQuery,
} from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { ApiError, api } from '@/lib/api-client';

const categories: readonly AdminAuditCategory[] = [
  'team',
  'roles',
  'security',
  'teachers',
  'schools',
  'requirements',
  'pipeline',
  'commissions',
  'invoices',
  'master_data',
  'terms',
  'templates',
  'notifications',
  'messages',
  'whatsapp',
  'other',
];

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'medium',
});

interface AuditFilters {
  q: string;
  category: string;
  action: string;
  actor_user_id: string;
  entity_type: string;
  entity_id: string;
  date_from: string;
  date_to: string;
  page: number;
}

function filtersFromParams(params: URLSearchParams): AuditFilters {
  const category = params.get('category') ?? '';
  const pageValue = Number.parseInt(params.get('page') ?? '1', 10);

  return {
    q: params.get('q') ?? '',
    category: categories.includes(category as AdminAuditCategory) ? category : '',
    action: params.get('action') ?? '',
    actor_user_id: params.get('actor_user_id') ?? '',
    entity_type: params.get('entity_type') ?? '',
    entity_id: params.get('entity_id') ?? '',
    date_from: params.get('date_from') ?? '',
    date_to: params.get('date_to') ?? '',
    page: Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1,
  };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function categoryLabel(category: string): string {
  return category
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatDateTime(value: string): string {
  return dateFormatter.format(new Date(value));
}

function prettyJson(value: unknown): string {
  if (value === null || value === undefined) {
    return 'No data';
  }
  return JSON.stringify(value, null, 2) ?? 'No data';
}

function AuditDetailDrawer({
  entryId,
  onClose,
}: {
  entryId: string | null;
  onClose: () => void;
}) {
  const detailQuery = useQuery({
    queryKey: ['admin', 'audit-log', entryId],
    queryFn: () => api.admin.auditLogs.get(entryId as string),
    enabled: entryId !== null,
  });

  return (
    <Dialog
      open={entryId !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        className="max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-card max-sm:border-x-0 max-sm:border-b-0 sm:inset-y-0 sm:top-0 sm:right-0 sm:left-auto sm:h-dvh sm:max-h-none sm:w-full sm:max-w-xl sm:translate-x-0 sm:translate-y-0 sm:rounded-none sm:border-y-0 sm:border-r-0 sm:p-6"
      >
        <DialogHeader className="shrink-0 pr-10">
          <DialogTitle>Audit log detail</DialogTitle>
          <DialogDescription>
            Read-only record with redacted before and after data.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
          {detailQuery.isLoading ? <PageLoader label="Loading audit entry" /> : null}

          {detailQuery.isError ? (
            detailQuery.error instanceof ApiError && detailQuery.error.code === 'NOT_FOUND' ? (
              <Alert variant="warning" title="Audit entry not found">
                This entry does not exist or has been purged after its two-year retention period.
              </Alert>
            ) : (
              <div className="space-y-3">
                <Alert variant="error" title="Could not load audit entry">
                  {detailQuery.error instanceof ApiError
                    ? detailQuery.error.message
                    : 'Try again.'}
                </Alert>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void detailQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            )
          ) : null}

          {detailQuery.isSuccess ? <AuditDetail entry={detailQuery.data} /> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AuditDetail({ entry }: { entry: AdminAuditLogDetail }) {
  const metadata: { label: string; value: string }[] = [
    { label: 'Time', value: formatDateTime(entry.created_at) },
    { label: 'Category', value: categoryLabel(entry.category) },
    { label: 'Action', value: entry.action },
    { label: 'Actor name', value: entry.actor.full_name ?? 'Not recorded' },
    { label: 'Actor email', value: entry.actor.email ?? 'Not recorded' },
    { label: 'Actor user ID', value: entry.actor.user_id ?? 'Not recorded' },
    {
      label: 'Entity',
      value:
        entry.entity_type === null && entry.entity_id === null
          ? 'Not recorded'
          : `${entry.entity_type ?? 'Unknown type'} / ${entry.entity_id ?? 'Unknown id'}`,
    },
    { label: 'IP address', value: entry.ip_address ?? 'Not recorded' },
    { label: 'User agent', value: entry.user_agent ?? 'Not recorded' },
    { label: 'Request ID', value: entry.request_id ?? 'Not recorded' },
  ];

  return (
    <div className="space-y-5 pb-2">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-ink">{entry.summary}</p>
        <p className="text-xs text-ink-muted">{formatDateTime(entry.created_at)}</p>
      </div>

      <dl className="grid gap-3 rounded-card border border-line bg-subtle p-4 text-sm sm:grid-cols-2">
        {metadata.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {item.label}
            </dt>
            <dd className="mt-0.5 break-words text-ink-secondary">{item.value}</dd>
          </div>
        ))}
      </dl>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">Before</p>
        <pre className="max-h-80 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-card border border-line bg-subtle p-3 font-mono text-xs leading-5 text-ink-secondary">
          {prettyJson(entry.before_data)}
        </pre>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">After</p>
        <pre className="max-h-80 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-card border border-line bg-subtle p-3 font-mono text-xs leading-5 text-ink-secondary">
          {prettyJson(entry.after_data)}
        </pre>
      </div>
    </div>
  );
}

function AdminAuditLogContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const paramsKey = searchParams.toString();
  const filters = filtersFromParams(new URLSearchParams(paramsKey));
  const [qDraft, setQDraft] = useState(filters.q);
  const [actionDraft, setActionDraft] = useState(filters.action);
  const [entityTypeDraft, setEntityTypeDraft] = useState(filters.entity_type);
  const [entityIdDraft, setEntityIdDraft] = useState(filters.entity_id);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const parsed = filtersFromParams(new URLSearchParams(paramsKey));
    setQDraft(parsed.q);
    setActionDraft(parsed.action);
    setEntityTypeDraft(parsed.entity_type);
    setEntityIdDraft(parsed.entity_id);
  }, [paramsKey]);

  function writeFilters(next: AuditFilters): void {
    const params = new URLSearchParams();
    if (next.q.trim() !== '') {
      params.set('q', next.q.trim());
    }
    if (next.category !== '') {
      params.set('category', next.category);
    }
    if (next.action.trim() !== '') {
      params.set('action', next.action.trim());
    }
    if (next.actor_user_id !== '') {
      params.set('actor_user_id', next.actor_user_id);
    }
    if (next.entity_type.trim() !== '') {
      params.set('entity_type', next.entity_type.trim());
    }
    if (isUuid(next.entity_id.trim())) {
      params.set('entity_id', next.entity_id.trim());
    }
    if (next.date_from !== '') {
      params.set('date_from', next.date_from);
    }
    if (next.date_to !== '') {
      params.set('date_to', next.date_to);
    }
    if (next.page > 1) {
      params.set('page', String(next.page));
    }
    const query = params.toString();
    router.replace(query === '' ? pathname : `${pathname}?${query}`, { scroll: false });
  }

  function updateFilters(patch: Partial<AuditFilters>): void {
    const next = { ...filters, ...patch };
    if (!('page' in patch)) {
      next.page = 1;
    }
    writeFilters(next);
  }

  const query: AdminAuditLogListQuery = {
    ...(filters.q === '' ? {} : { q: filters.q }),
    ...(filters.category === ''
      ? {}
      : { category: filters.category as AdminAuditCategory }),
    ...(filters.action === '' ? {} : { action: filters.action }),
    ...(isUuid(filters.actor_user_id) ? { actor_user_id: filters.actor_user_id } : {}),
    ...(filters.entity_type === '' ? {} : { entity_type: filters.entity_type }),
    ...(isUuid(filters.entity_id) ? { entity_id: filters.entity_id } : {}),
    ...(filters.date_from === ''
      ? {}
      : { date_from: new Date(`${filters.date_from}T00:00:00`).toISOString() }),
    ...(filters.date_to === ''
      ? {}
      : { date_to: new Date(`${filters.date_to}T23:59:59.999`).toISOString() }),
    page: filters.page,
    limit: 25,
  };

  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', query],
    queryFn: () => api.admin.auditLogs.list(query),
  });
  const teamQuery = useQuery({
    queryKey: ['admin', 'team', 'audit-actors'],
    queryFn: () => api.admin.team.list({ page: 1, limit: 100 }),
  });

  const items = logsQuery.data?.items ?? [];
  const pagination = logsQuery.data?.pagination;
  const activeCount = [
    filters.q,
    filters.category,
    filters.action,
    filters.actor_user_id,
    filters.entity_type,
    filters.entity_id,
    filters.date_from,
    filters.date_to,
  ].filter((value) => value !== '').length;
  const invalidEntityId =
    entityIdDraft.trim() !== '' && !isUuid(entityIdDraft.trim()) ? true : false;

  function clearFilters(): void {
    setQDraft('');
    setActionDraft('');
    setEntityTypeDraft('');
    setEntityIdDraft('');
    router.replace(pathname, { scroll: false });
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Admin
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            Audit log
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            Read-only record of administrative actions. Entries are retained for two years and
            sensitive values are redacted.
          </p>
        </header>

        <FilterPanel activeCount={activeCount} onClear={clearFilters}>
          <FormField id="audit-filter-q" label="Search">
            <Input
              value={qDraft}
              placeholder="Summary, action, actor or entity"
              onChange={(event) => {
                const value = event.target.value;
                setQDraft(value);
                updateFilters({ q: value });
              }}
            />
          </FormField>
          <FormField id="audit-filter-category" label="Category">
            <SearchableSelect
              value={filters.category}
              onChange={(value) => updateFilters({ category: value })}
              options={[
                { value: '', label: 'All categories' },
                ...categories.map((category) => ({
                  value: category,
                  label: categoryLabel(category),
                })),
              ]}
              placeholder="All categories"
              searchPlaceholder="Search categories"
              emptyMessage="No categories found."
            />
          </FormField>
          <FormField id="audit-filter-action" label="Action">
            <Input
              value={actionDraft}
              placeholder="e.g. team.member_suspended"
              onChange={(event) => {
                const value = event.target.value;
                setActionDraft(value);
                updateFilters({ action: value });
              }}
            />
          </FormField>
          <FormField id="audit-filter-actor" label="Actor">
            <SearchableSelect
              value={filters.actor_user_id}
              onChange={(value) => updateFilters({ actor_user_id: value })}
              options={[
                { value: '', label: 'Any actor' },
                ...(teamQuery.data?.items ?? []).map((member) => ({
                  value: member.user_id,
                  label: `${member.full_name ?? member.email} (${member.email})`,
                })),
              ]}
              placeholder="Any actor"
              searchPlaceholder="Search admins"
              emptyMessage="No admins found."
            />
          </FormField>
          <FormField id="audit-filter-entity-type" label="Entity type">
            <Input
              value={entityTypeDraft}
              placeholder="e.g. admin_user"
              onChange={(event) => {
                const value = event.target.value;
                setEntityTypeDraft(value);
                updateFilters({ entity_type: value });
              }}
            />
          </FormField>
          <FormField
            id="audit-filter-entity-id"
            label="Entity ID"
            hint="Enter a complete UUID to filter."
            error={invalidEntityId ? 'Enter a valid UUID.' : undefined}
          >
            <Input
              value={entityIdDraft}
              placeholder="Entity UUID"
              onChange={(event) => {
                const value = event.target.value;
                setEntityIdDraft(value);
                if (isUuid(value.trim()) || value.trim() === '') {
                  updateFilters({ entity_id: value });
                }
              }}
            />
          </FormField>
          <FormField id="audit-filter-from" label="From date" hint="IST date.">
            <DatePicker
              value={filters.date_from}
              onChange={(value) => updateFilters({ date_from: value })}
            />
          </FormField>
          <FormField id="audit-filter-to" label="To date" hint="IST date.">
            <DatePicker
              value={filters.date_to}
              onChange={(value) => updateFilters({ date_to: value })}
            />
          </FormField>
        </FilterPanel>

        {logsQuery.isLoading ? <PageLoader label="Loading audit log" /> : null}

        {logsQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load audit log">
              {logsQuery.error instanceof ApiError
                ? logsQuery.error.message
                : 'Refresh the page and try again.'}
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void logsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {logsQuery.isSuccess && items.length === 0 ? (
          <Alert
            variant="info"
            title={activeCount > 0 ? 'No audit entries match these filters' : 'No audit entries yet'}
          >
            {activeCount > 0
              ? 'Try different filters or clear them.'
              : 'Administrative actions will appear here once they happen.'}
          </Alert>
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-3 py-3">Time</th>
                    <th className="px-3 py-3">Actor</th>
                    <th className="px-3 py-3">Action</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Entity</th>
                    <th className="px-3 py-3">Summary</th>
                    <th className="px-3 py-3">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((entry) => (
                    <tr key={entry.id} className="align-top">
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-ink-secondary">
                        {formatDateTime(entry.created_at)}
                      </td>
                      <td className="px-3 py-3 text-xs text-ink-secondary">
                        <p className="font-medium text-ink">
                          {entry.actor.full_name ?? entry.actor.email ?? 'Unknown actor'}
                        </p>
                        {entry.actor.full_name !== null && entry.actor.email !== null ? (
                          <p className="text-ink-muted">{entry.actor.email}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-ink">
                        {entry.action}
                      </td>
                      <td className="px-3 py-3 text-xs text-ink-secondary">
                        {categoryLabel(entry.category)}
                      </td>
                      <td className="px-3 py-3 text-xs text-ink-secondary">
                        {entry.entity_type === null ? (
                          '—'
                        ) : (
                          <>
                            <p className="font-medium text-ink">{entry.entity_type}</p>
                            {entry.entity_id !== null ? (
                              <p className="max-w-32 break-all text-ink-muted">
                                {entry.entity_id}
                              </p>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td className="max-w-md px-3 py-3 text-ink-secondary">
                        <p className="break-words">{entry.summary}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          onClick={() => setSelectedId(entry.id)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 lg:hidden">
              {items.map((entry) => (
                <Card key={entry.id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-ink">{entry.summary}</p>
                        <p className="mt-1 font-mono text-xs text-ink-muted">{entry.action}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                        {categoryLabel(entry.category)}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {formatDateTime(entry.created_at)}
                    </p>
                    <p className="break-words text-sm text-ink-secondary">
                      {entry.actor.full_name ?? entry.actor.email ?? 'Unknown actor'}
                      {entry.actor.email !== null && entry.actor.full_name !== null
                        ? ` · ${entry.actor.email}`
                        : ''}
                    </p>
                    {entry.entity_type !== null ? (
                      <p className="break-all text-xs text-ink-muted">
                        {entry.entity_type}
                        {entry.entity_id === null ? '' : ` / ${entry.entity_id}`}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      onClick={() => setSelectedId(entry.id)}
                    >
                      View details
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        ) : null}

        {pagination !== undefined && pagination.total_pages > 1 ? (
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={filters.page <= 1}
              onClick={() => updateFilters({ page: Math.max(1, filters.page - 1) })}
            >
              Previous
            </Button>
            <span className="text-sm text-ink-secondary">
              Page {pagination.page} of {pagination.total_pages}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={filters.page >= pagination.total_pages}
              onClick={() => updateFilters({ page: filters.page + 1 })}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>

      <AuditDetailDrawer entryId={selectedId} onClose={() => setSelectedId(null)} />
    </AppShell>
  );
}

export default function AdminAuditLogPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading audit log" />}>
        <AdminAuditLogContent />
      </Suspense>
    </RoleGuard>
  );
}
