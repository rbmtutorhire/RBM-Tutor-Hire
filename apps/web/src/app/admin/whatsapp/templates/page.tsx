'use client';

import type { WhatsappTemplate, WhatsappTemplateListQuery } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, RefreshCw, Search, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError } from '@/lib/api-client';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

const tabs = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'disabled', label: 'Disabled' },
] as const;

type StatusFilter = (typeof tabs)[number]['value'];

const statusStyles: Record<WhatsappTemplate['status'], string> = {
  draft: 'bg-subtle text-ink-secondary',
  pending: 'bg-warning-soft text-warning',
  approved: 'bg-success-soft text-success',
  rejected: 'bg-danger-soft text-danger',
  disabled: 'bg-subtle text-ink-muted',
};

const categoryLabels: Record<WhatsappTemplate['category'], string> = {
  MARKETING: 'Marketing',
  UTILITY: 'Utility',
  AUTHENTICATION: 'Authentication',
};

interface ActionState {
  id: string;
  action: 'submit' | 'sync';
}

interface RowError {
  code: string;
  message: string;
}

function formatDate(value: string | null): string {
  return value === null ? 'Not yet' : dateFormatter.format(new Date(value));
}

function StatusPill({ status }: { status: WhatsappTemplate['status'] }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyles[status]}`}
    >
      {status}
    </span>
  );
}

function emptyMessage(status: StatusFilter, filtered: boolean): { title: string; body: string } {
  if (filtered) {
    return {
      title: 'No templates match these filters.',
      body: 'Reset the filters or try a broader search.',
    };
  }

  if (status === '') {
    return {
      title: 'No templates yet.',
      body: 'Create a draft template, then submit it to Meta for approval.',
    };
  }

  return {
    title: `No ${status} templates.`,
    body:
      status === 'draft'
        ? 'Create a draft template to get started.'
        : 'Templates appear here when they reach this status.',
  };
}

export default function WhatsAppTemplatesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [status, setStatus] = useState<StatusFilter>('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [page, setPage] = useState(1);
  const [actionErrors, setActionErrors] = useState<Record<string, RowError>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [status, q, category, language]);

  const query: WhatsappTemplateListQuery = {
    page,
    limit: 20,
    ...(status === '' ? {} : { status }),
    ...(q === '' ? {} : { q }),
    ...(category === '' ? {} : { category: category as WhatsappTemplate['category'] }),
    ...(language === '' ? {} : { language }),
  };

  const templatesQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'templates', query],
    queryFn: () => api.admin.whatsapp.templates.list(query),
    placeholderData: (previous) => previous,
  });

  const actionMutation = useMutation({
    mutationFn: (input: ActionState) =>
      input.action === 'submit'
        ? api.admin.whatsapp.templates.submit(input.id)
        : api.admin.whatsapp.templates.sync(input.id),
    onSuccess: async (template, input) => {
      success(
        input.action === 'submit'
          ? 'Template submitted to Meta'
          : `Status synced: ${template.status}`,
        input.action === 'submit'
          ? 'Meta now reviews this template. Use Sync status to check the result.'
          : undefined,
      );
      setActionErrors((current) => {
        const next = { ...current };
        delete next[input.id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'templates'] });
    },
    onError: (error, input) => {
      setActionErrors((current) => ({
        ...current,
        [input.id]: {
          code: error instanceof ApiError ? error.code : 'UNKNOWN_ERROR',
          message:
            error instanceof ApiError
              ? error.message
              : 'The template action could not be completed.',
        },
      }));
    },
  });

  const items = templatesQuery.data?.items ?? [];
  const pagination = templatesQuery.data?.pagination;
  const filterActive = q !== '' || category !== '' || language !== '';
  const empty = emptyMessage(status, filterActive);
  const inUseError = Object.values(actionErrors).find((error) => error.code === 'TEMPLATE_IN_USE');

  function resetFilters(): void {
    setSearch('');
    setQ('');
    setCategory('');
    setLanguage('');
  }

  function busyFor(templateId: string, action: 'submit' | 'sync'): boolean {
    return (
      actionMutation.isPending &&
      actionMutation.variables?.id === templateId &&
      actionMutation.variables.action === action
    );
  }

  function renderActions(template: WhatsappTemplate) {
    const busy = actionMutation.isPending;

    if (template.status === 'draft') {
      return (
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-8 text-xs"
            aria-label={`Edit draft template ${template.name}`}
            onClick={() => router.push(`/admin/whatsapp/templates/${template.template_id}/edit`)}
          >
            <Pencil aria-hidden="true" className="size-3.5" />
            Edit
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-h-8 text-xs"
            aria-label={`Submit template ${template.name} to Meta`}
            loading={busyFor(template.template_id, 'submit')}
            disabled={busy}
            onClick={() => actionMutation.mutate({ id: template.template_id, action: 'submit' })}
          >
            <Send aria-hidden="true" className="size-3.5" />
            Submit to Meta
          </Button>
        </div>
      );
    }

    if (template.status === 'pending') {
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-8 text-xs"
          aria-label={`Sync status for template ${template.name}`}
          loading={busyFor(template.template_id, 'sync')}
          disabled={busy}
          onClick={() => actionMutation.mutate({ id: template.template_id, action: 'sync' })}
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          Sync status
        </Button>
      );
    }

    if (template.status === 'rejected') {
      return (
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-8 text-xs"
            aria-label={`Sync status for template ${template.name}`}
            loading={busyFor(template.template_id, 'sync')}
            disabled={busy}
            onClick={() => actionMutation.mutate({ id: template.template_id, action: 'sync' })}
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Sync status
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-8 text-xs"
            aria-label={`Create a new version of template ${template.name}`}
            onClick={() => router.push(`/admin/whatsapp/templates/${template.template_id}/version`)}
          >
            New version
          </Button>
        </div>
      );
    }

    if (template.status === 'approved') {
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-8 text-xs"
          aria-label={`Create a new version of template ${template.name}`}
          onClick={() => router.push(`/admin/whatsapp/templates/${template.template_id}/version`)}
        >
          New version
        </Button>
      );
    }

    return <span className="text-xs text-ink-muted">History only</span>;
  }

  function errorFor(templateId: string): RowError | undefined {
    return actionErrors[templateId];
  }

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-4">
          <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-ink">Templates</h1>
              <p className="text-xs text-ink-secondary">
                Create message templates, submit them to Meta and follow approval status.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="min-h-8 text-xs"
              leadingIcon={<Plus aria-hidden="true" className="size-3.5" />}
              onClick={() => router.push('/admin/whatsapp/templates/new')}
            >
              New template
            </Button>
          </header>

          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Template status"
              className="flex gap-1 overflow-x-auto rounded-card border border-line bg-surface p-1"
            >
              {tabs.map((tab) => {
                const selected = status === tab.value;

                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`inline-flex min-h-11 shrink-0 items-center rounded-control px-3 text-sm font-semibold ${
                      selected
                        ? 'bg-primary-soft text-primary'
                        : 'text-ink-secondary hover:bg-subtle hover:text-ink'
                    }`}
                    onClick={() => setStatus(tab.value)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <Card>
              <CardContent className="grid gap-2 pt-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_auto]">
                <div className="relative">
                  <label htmlFor="template-search" className="sr-only">
                    Search templates
                  </label>
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
                  />
                  <Input
                    id="template-search"
                    className="h-8 pl-8 text-xs"
                    value={search}
                    placeholder="Search template name or body"
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="template-category-filter" className="sr-only">
                    Filter by category
                  </label>
                  <Select
                    id="template-category-filter"
                    className="h-8 text-xs"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                  >
                    <option value="">Any category</option>
                    <option value="MARKETING">Marketing</option>
                    <option value="UTILITY">Utility</option>
                    <option value="AUTHENTICATION">Authentication</option>
                  </Select>
                </div>
                <div>
                  <label htmlFor="template-language-filter" className="sr-only">
                    Filter by language
                  </label>
                  <Select
                    id="template-language-filter"
                    className="h-8 text-xs"
                    value={language}
                    onChange={(event) => setLanguage(event.target.value)}
                  >
                    <option value="">Any language</option>
                    <option value="en">en</option>
                    <option value="en_US">en_US</option>
                    <option value="hi">hi</option>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-3 md:justify-end">
                  {filterActive ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-8 text-xs"
                      onClick={resetFilters}
                    >
                      Reset filters
                    </Button>
                  ) : null}
                  <span className="whitespace-nowrap text-xs text-ink-muted">
                    {pagination === undefined ? 'Loading...' : `${pagination.total} templates`}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {inUseError === undefined ? null : (
            <Alert variant="error" title="Template is still in use">
              <p>{inUseError.message}</p>
              <p className="mt-1">Campaign links will appear here once campaign screens exist.</p>
            </Alert>
          )}

          {templatesQuery.isError ? (
            <Alert variant="error" title="Templates could not be loaded">
              <p>The list could not be refreshed. Check your connection and try again.</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3"
                onClick={() => void templatesQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : null}

          {templatesQuery.isPending ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading templates">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-card bg-subtle" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
                <div className="space-y-1">
                  <p className="text-base font-semibold text-ink">{empty.title}</p>
                  <p className="text-xs text-ink-secondary">{empty.body}</p>
                </div>
                {filterActive ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-8 text-xs"
                    onClick={resetFilters}
                  >
                    Reset filters
                  </Button>
                ) : status === '' || status === 'draft' ? (
                  <Button
                    type="button"
                    className="min-h-8 text-xs"
                    leadingIcon={<Plus aria-hidden="true" className="size-3.5" />}
                    onClick={() => router.push('/admin/whatsapp/templates/new')}
                  >
                    New template
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <>
              <div
                role="tabpanel"
                className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block"
              >
                <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                  <thead className="border-b border-line bg-subtle/60 text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Template
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Category
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Variables
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Created
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((template) => {
                      const error = errorFor(template.template_id);

                      return (
                        <tr
                          key={template.template_id}
                          className="border-b border-line align-top last:border-b-0"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-ink">{template.name}</p>
                            <p className="text-xs text-ink-muted">
                              v{template.version} · {template.language}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-ink-secondary">
                            {categoryLabels[template.category]}
                          </td>
                          <td className="px-4 py-3">
                            <StatusPill status={template.status} />
                            {template.status === 'rejected' &&
                            template.rejection_reason !== null ? (
                              <p className="mt-2 max-w-64 text-xs text-danger">
                                {template.rejection_reason}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-ink-secondary">
                            {template.variables}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                            {formatDate(template.created_at)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {renderActions(template)}
                            {error === undefined ? null : (
                              <p role="alert" className="mt-2 max-w-72 text-xs text-danger">
                                {error.message}
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 lg:hidden">
                {items.map((template) => {
                  const error = errorFor(template.template_id);

                  return (
                    <Card key={template.template_id}>
                      <CardContent className="space-y-3 pt-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words font-semibold text-ink">{template.name}</p>
                            <p className="text-xs text-ink-muted">
                              v{template.version} · {template.language} ·{' '}
                              {categoryLabels[template.category]}
                            </p>
                          </div>
                          <StatusPill status={template.status} />
                        </div>

                        {template.status === 'rejected' && template.rejection_reason !== null ? (
                          <p className="text-xs text-danger">{template.rejection_reason}</p>
                        ) : null}

                        <dl className="grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                              Variables
                            </dt>
                            <dd className="tabular-nums text-ink-secondary">
                              {template.variables}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                              Created
                            </dt>
                            <dd className="text-ink-secondary">
                              {formatDate(template.created_at)}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                              Submitted
                            </dt>
                            <dd className="text-ink-secondary">
                              {formatDate(template.submitted_at)}
                            </dd>
                          </div>
                        </dl>

                        <div className="flex flex-col gap-2">{renderActions(template)}</div>
                        {error === undefined ? null : (
                          <p role="alert" className="text-xs text-danger">
                            {error.message}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {pagination !== undefined && pagination.total_pages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-ink-secondary">
                    Page {pagination.page} of {pagination.total_pages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-8 text-xs"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-8 text-xs"
                      disabled={pagination.page >= pagination.total_pages}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
