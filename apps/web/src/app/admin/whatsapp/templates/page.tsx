'use client';

import type { WhatsappTemplate, WhatsappTemplateListQuery } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, Pencil, Plus, RefreshCw, Search, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type MouseEvent as ReactMouseEvent, useEffect, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { TemplateBuilderPreviewDialog } from '@/components/whatsapp/template-builder-preview';
import type { PreviewPlatform } from '@/components/whatsapp/template-device-preview';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError } from '@/lib/api-client';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';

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
  disabled: 'bg-subtle text-ink-secondary',
};

const categoryLabels: Record<WhatsappTemplate['category'], string> = {
  MARKETING: 'Marketing',
  UTILITY: 'Utility',
  AUTHENTICATION: 'Authentication',
};

interface ActionState {
  id: string;
  action: 'submit' | 'sync' | 'disable';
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

function AssignAudienceControl({ template }: { template: WhatsappTemplate }) {
  const { audiences, refreshAudiences } = useWhatsappAccount();
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [audienceId, setAudienceId] = useState('');
  const activeAudiences = audiences.filter((audience) => audience.is_active);
  const assignMutation = useMutation({
    mutationFn: () =>
      api.admin.whatsapp.templates.assignAudience(template.template_id, {
        audience_id: audienceId,
      }),
    onSuccess: async (updated) => {
      const audience = audiences.find((item) => item.audience_id === audienceId);
      success(
        'Template assigned',
        `${updated.name} now belongs to ${audience?.name ?? 'the selected audience'}.`,
      );
      setAudienceId('');
      await Promise.all([
        refreshAudiences(),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'templates'] }),
      ]);
    },
  });
  const selectId = `assign-template-${template.template_id}`;

  return (
    <div className="flex flex-col gap-2 text-left">
      <label htmlFor={selectId} className="text-xs font-semibold text-ink-secondary">
        Assign to audience
      </label>
      <div className="flex flex-wrap gap-2">
        <Select
          id={selectId}
          className="h-11 min-w-36 text-xs"
          value={audienceId}
          disabled={assignMutation.isPending || activeAudiences.length === 0}
          onChange={(event) => setAudienceId(event.target.value)}
        >
          <option value="">Choose an audience</option>
          {activeAudiences.map((audience) => (
            <option key={audience.audience_id} value={audience.audience_id}>
              {audience.name}
            </option>
          ))}
        </Select>
        <Button
          type="button"
          size="sm"
          className="min-h-11 text-xs"
          loading={assignMutation.isPending}
          disabled={assignMutation.isPending || audienceId === ''}
          onClick={() => assignMutation.mutate()}
        >
          Assign
        </Button>
      </div>
      {assignMutation.isError ? (
        <p role="alert" className="max-w-72 text-xs text-danger">
          {assignMutation.error instanceof ApiError
            ? assignMutation.error.message
            : 'The template could not be assigned.'}
        </p>
      ) : null}
    </div>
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
  const { selectedAudience } = useWhatsappAccount();
  const inactiveAudience = selectedAudience?.is_active === false;
  const [status, setStatus] = useState<StatusFilter>('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [actionErrors, setActionErrors] = useState<Record<string, RowError>>({});
  const [disableTarget, setDisableTarget] = useState<WhatsappTemplate | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<WhatsappTemplate | null>(null);
  const [previewPlatform, setPreviewPlatform] = useState<PreviewPlatform>('android');

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [status, q, category, language, unassignedOnly]);

  const query: WhatsappTemplateListQuery = {
    page,
    limit: 20,
    ...(status === '' ? {} : { status }),
    ...(q === '' ? {} : { q }),
    ...(category === '' ? {} : { category: category as WhatsappTemplate['category'] }),
    ...(language === '' ? {} : { language }),
    ...(unassignedOnly ? { unassigned: 'true' as const } : {}),
  };

  const templatesQuery = useQuery({
    queryKey: whatsappQueryKey('templates', query),
    queryFn: () => api.admin.whatsapp.templates.list(query),
    placeholderData: (previous) => previous,
  });

  const actionMutation = useMutation({
    mutationFn: (input: ActionState) =>
      input.action === 'submit'
        ? api.admin.whatsapp.templates.submit(input.id)
        : input.action === 'sync'
          ? api.admin.whatsapp.templates.sync(input.id)
          : api.admin.whatsapp.templates.disable(input.id),
    onSuccess: async (template, input) => {
      success(
        input.action === 'submit'
          ? 'Template submitted to Meta'
          : input.action === 'sync'
            ? `Status synced: ${template.status}`
            : 'Template disabled',
        input.action === 'submit'
          ? 'Meta now reviews this version. The previous approved version stays available until Meta approves it.'
          : input.action === 'disable'
            ? 'It stays in Meta but is history only here and cannot be used in new campaigns.'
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
      const code = error instanceof ApiError ? error.code : 'UNKNOWN_ERROR';

      setActionErrors((current) => ({
        ...current,
        [input.id]: {
          code,
          message:
            error instanceof ApiError
              ? error.message
              : 'The template action could not be completed.',
        },
      }));

      if (code === 'META_TEMPLATE_NOT_VISIBLE') {
        void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'templates'] });
      }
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

  function busyFor(templateId: string, action: ActionState['action']): boolean {
    return (
      actionMutation.isPending &&
      actionMutation.variables?.id === templateId &&
      actionMutation.variables.action === action
    );
  }

  function renderActions(template: WhatsappTemplate) {
    const busy = actionMutation.isPending;
    const previewButton = (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 text-xs"
        aria-label={`Preview template ${template.name}`}
        onClick={() => setPreviewTemplate(template)}
      >
        <Eye aria-hidden="true" className="size-3.5" />
        Preview
      </Button>
    );

    if (template.status === 'draft') {
      return (
        <div className="flex flex-wrap justify-end gap-1">
          {previewButton}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-xs"
            aria-label={`Edit draft template ${template.name}`}
            onClick={() => router.push(`/admin/whatsapp/templates/${template.template_id}/edit`)}
          >
            <Pencil aria-hidden="true" className="size-3.5" />
            Edit
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-h-11 text-xs"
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
        <div className="flex flex-wrap justify-end gap-1">
          {previewButton}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-xs"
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
            className="min-h-11 text-xs text-danger"
            aria-label={`Disable template ${template.name}`}
            disabled={busy}
            onClick={() => setDisableTarget(template)}
          >
            <Ban aria-hidden="true" className="size-3.5" />
            Disable
          </Button>
        </div>
      );
    }

    if (template.status === 'rejected') {
      return (
        <div className="flex flex-wrap justify-end gap-1">
          {previewButton}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-xs"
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
            className="min-h-11 text-xs"
            aria-label={`Create a new version of template ${template.name}`}
            onClick={() => router.push(`/admin/whatsapp/templates/${template.template_id}/version`)}
          >
            New version
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-xs text-danger"
            aria-label={`Disable template ${template.name}`}
            disabled={busy}
            onClick={() => setDisableTarget(template)}
          >
            <Ban aria-hidden="true" className="size-3.5" />
            Disable
          </Button>
        </div>
      );
    }

    if (template.status === 'approved') {
      return (
        <div className="flex flex-wrap justify-end gap-1">
          {previewButton}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-xs"
            aria-label={`Create a new version of template ${template.name}`}
            onClick={() => router.push(`/admin/whatsapp/templates/${template.template_id}/version`)}
          >
            New version
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 text-xs text-danger"
            aria-label={`Disable template ${template.name}`}
            disabled={busy}
            onClick={() => setDisableTarget(template)}
          >
            <Ban aria-hidden="true" className="size-3.5" />
            Disable
          </Button>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-xs text-ink-muted">History only</span>
        {previewButton}
      </div>
    );
  }

  function errorFor(templateId: string): RowError | undefined {
    return actionErrors[templateId];
  }

  function openPreviewFromRow(
    event: ReactMouseEvent<HTMLElement>,
    template: WhatsappTemplate,
  ): void {
    const target = event.target;

    if (
      target instanceof Element &&
      target.closest('button, a, input, select, textarea, [role="button"]') !== null
    ) {
      return;
    }

    const selection = window.getSelection();

    if (selection !== null && selection.toString().trim().length > 0) {
      return;
    }

    setPreviewTemplate(template);
  }

  function formatCheckedAt(value: string | null): string {
    return value === null ? 'just now' : dateFormatter.format(new Date(value));
  }

  function renderRowNotice(template: WhatsappTemplate, error: RowError | undefined) {
    if (error === undefined) {
      return null;
    }

    if (error.code === 'META_TEMPLATE_NOT_VISIBLE' && template.status === 'pending') {
      return (
        <div
          role="status"
          className="mt-2 max-w-72 rounded-card border border-warning/30 bg-warning-soft p-2 text-left"
        >
          <p className="text-xs font-semibold text-warning">
            Meta hasn&apos;t listed this template yet
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Last checked {formatCheckedAt(template.last_synced_at)}. Wait a minute, then sync again.
            If it keeps happening, check the WABA ID in Settings and the template name and language.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2 min-h-11 text-xs"
            aria-label={`Sync status again for template ${template.name}`}
            loading={busyFor(template.template_id, 'sync')}
            disabled={actionMutation.isPending}
            onClick={() => actionMutation.mutate({ id: template.template_id, action: 'sync' })}
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Sync again
          </Button>
        </div>
      );
    }

    return (
      <p role="alert" className="mt-2 max-w-72 text-xs text-danger">
        {error.message}
      </p>
    );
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
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={unassignedOnly ? 'primary' : 'outline'}
                size="sm"
                className="min-h-11 text-xs"
                aria-pressed={unassignedOnly}
                onClick={() => setUnassignedOnly((current) => !current)}
              >
                Unassigned templates
              </Button>
              <Button
                type="button"
                size="sm"
                className="min-h-11 text-xs"
                disabled={inactiveAudience}
                leadingIcon={<Plus aria-hidden="true" className="size-3.5" />}
                onClick={() => router.push('/admin/whatsapp/templates/new')}
              >
                New template
              </Button>
            </div>
          </header>

          {inactiveAudience ? (
            <Alert variant="warning" title="This audience is inactive">
              <p>
                Existing templates stay available, but new templates and campaigns are blocked for
                this audience until it is activated again in Settings → Audiences.
              </p>
            </Alert>
          ) : null}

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
                    className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control px-3 text-sm font-semibold ${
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
                    className="h-11 pl-8 text-xs"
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
                    className="h-11 text-xs"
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
                    className="h-11 text-xs"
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
                      className="min-h-11 text-xs"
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
              {inUseError.message.toLowerCase().includes('campaign') ? (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 min-h-11"
                  onClick={() => router.push('/admin/whatsapp/campaigns')}
                >
                  Open broadcasts
                </Button>
              ) : null}
            </Alert>
          )}

          {templatesQuery.isError ? (
            <Alert variant="error" title="Templates could not be loaded">
              <p>The list could not be refreshed. Check your connection and try again.</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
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
          ) : templatesQuery.isError ? null : items.length === 0 ? (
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
                    className="min-h-11 text-xs"
                    onClick={resetFilters}
                  >
                    Reset filters
                  </Button>
                ) : (status === '' || status === 'draft') && !inactiveAudience ? (
                  <Button
                    type="button"
                    className="min-h-11 text-xs"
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
                          className="cursor-pointer border-b border-line align-top transition-colors last:border-b-0 hover:bg-subtle/40"
                          onClick={(event) => openPreviewFromRow(event, template)}
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-ink">{template.name}</p>
                            <p className="text-xs text-ink-muted">
                              v{template.version} · {template.language}
                              {template.audience_id === null ? ' · Unassigned' : ''}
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
                            {template.audience_id === null ? (
                              <div className="mb-3 flex justify-end">
                                <AssignAudienceControl template={template} />
                              </div>
                            ) : null}
                            {renderActions(template)}
                            {renderRowNotice(template, error)}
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
                    <Card
                      key={template.template_id}
                      className="cursor-pointer transition-colors hover:bg-subtle/40"
                      onClick={(event) => openPreviewFromRow(event, template)}
                    >
                      <CardContent className="space-y-3 pt-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words font-semibold text-ink">{template.name}</p>
                            <p className="text-xs text-ink-muted">
                              v{template.version} · {template.language} ·{' '}
                              {categoryLabels[template.category]}
                              {template.audience_id === null ? ' · Unassigned' : ''}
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

                        {template.audience_id === null ? (
                          <AssignAudienceControl template={template} />
                        ) : null}
                        <div className="flex flex-col gap-2">{renderActions(template)}</div>
                        {renderRowNotice(template, error)}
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
                      className="min-h-11 text-xs"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 text-xs"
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

        {previewTemplate === null ? null : (
          <TemplateBuilderPreviewDialog
            template={previewTemplate}
            platform={previewPlatform}
            onPlatformChange={setPreviewPlatform}
            onClose={() => setPreviewTemplate(null)}
          />
        )}

        <ConfirmDialog
          open={disableTarget !== null}
          title={disableTarget === null ? 'Disable template?' : `Disable "${disableTarget.name}"?`}
          description={
            disableTarget?.status === 'pending'
              ? 'This template is still pending. Disabling stops status tracking here; it stays in Meta and becomes history only. If Meta never lists it, you can create a new template instead.'
              : 'This marks the template disabled in RBMTutorHire only. It stays in Meta, becomes history only, cannot be re-enabled and cannot be used in new campaigns.'
          }
          confirmLabel="Disable template"
          tone="danger"
          loading={actionMutation.isPending && actionMutation.variables?.action === 'disable'}
          onCancel={() => setDisableTarget(null)}
          onConfirm={() => {
            if (disableTarget === null) {
              return;
            }

            actionMutation.mutate(
              { id: disableTarget.template_id, action: 'disable' },
              { onSettled: () => setDisableTarget(null) },
            );
          }}
        />
      </AppShell>
    </RoleGuard>
  );
}
