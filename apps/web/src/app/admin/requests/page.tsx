'use client';

import type { AdminRequestCard, PipelineStatus, RequestListQuery } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw, Send, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { useAuth } from '@/components/auth-provider';
import {
  AdminRequestCardDetails,
  AdminRequestCardView,
} from '@/components/requests/admin-request-card';
import { BulkSourceSheet } from '@/components/requests/bulk-source-sheet';
import { SendRequestSheet } from '@/components/requests/send-request-sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { DatePicker } from '@/components/ui/date-picker';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useSnackbar } from '@/components/ui/snackbar';
import { adminHasPermission } from '@/lib/admin-permissions';
import { api } from '@/lib/api-client';
import {
  adminStatusLabels,
  contactLine,
  dateInputToEndIso,
  dateInputToStartIso,
  formatIstDateTime,
  pipelineStatuses,
} from '@/lib/requests';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stageAccent(status: PipelineStatus): string {
  if (status === 'sourced') return 'border-t-ink-muted';
  if (status === 'sent') return 'border-t-info';
  if (status === 'interested' || status === 'selected') return 'border-t-accent';
  if (status === 'interview_scheduled') return 'border-t-warning';
  if (status === 'interview_completed') return 'border-t-info';
  if (status === 'sent_to_school') return 'border-t-primary';
  if (status === 'final_selected' || status === 'joined') return 'border-t-success';
  return 'border-t-danger';
}

function AdminRequestsContent() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const snackbar = useSnackbar();
  const { user } = useAuth();
  const admin = user?.role === 'admin' ? user.admin : undefined;
  const canUsePipeline = adminHasPermission(admin, 'pipeline');
  const canViewRequirements = adminHasPermission(admin, 'requirements');
  const canSeeTeacherOptions = adminHasPermission(admin, 'teachers');
  const [status, setStatus] = useState<'' | PipelineStatus>('');
  const requirementParam = searchParams.get('requirement_id');
  const requirementId =
    requirementParam !== null && uuidPattern.test(requirementParam) ? requirementParam : '';
  const [teacherId, setTeacherId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [sendOpen, setSendOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<AdminRequestCard | null>(null);
  const [visibleByStatus, setVisibleByStatus] = useState<Partial<Record<PipelineStatus, number>>>(
    {},
  );
  const [columnData, setColumnData] = useState<
    Partial<Record<PipelineStatus, AdminRequestCard[]>>
  >({});
  const [columnLoading, setColumnLoading] = useState<PipelineStatus | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  function scrollBoard(direction: 'left' | 'right'): void {
    boardRef.current?.scrollBy({ left: direction === 'left' ? -320 : 320, behavior: 'smooth' });
  }

  function jumpToStage(status: string): void {
    const target = document.getElementById(`pipeline-column-${status}`);
    target?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }

  function updateRequirementParam(value: string): void {
    const params = new URLSearchParams(searchParams.toString());
    if (value === '') {
      params.delete('requirement_id');
    } else {
      params.set('requirement_id', value);
    }
    const queryString = params.toString();
    router.replace(queryString === '' ? '/admin/requests' : `/admin/requests?${queryString}`, {
      scroll: false,
    });
  }

  const filterCount = [status, requirementId, teacherId, dateFrom, dateTo].filter(
    (value) => value !== '',
  ).length;

  function clearFilters(): void {
    setStatus('');
    setTeacherId('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    if (requirementId !== '') {
      updateRequirementParam('');
    }
  }

  const dateFromIso = dateFrom === '' ? undefined : dateInputToStartIso(dateFrom);
  const dateToIso = dateTo === '' ? undefined : dateInputToEndIso(dateTo);

  const query: RequestListQuery = {
    ...(status === '' ? {} : { status }),
    ...(requirementId === '' ? {} : { requirement_id: requirementId }),
    ...(teacherId === '' ? {} : { teacher_id: teacherId }),
    ...(dateFromIso === undefined ? {} : { date_from: dateFromIso }),
    ...(dateToIso === undefined ? {} : { date_to: dateToIso }),
    page,
    limit: 100,
  };

  const boardFilters: RequestListQuery = {
    ...(requirementId === '' ? {} : { requirement_id: requirementId }),
    ...(teacherId === '' ? {} : { teacher_id: teacherId }),
    ...(dateFromIso === undefined ? {} : { date_from: dateFromIso }),
    ...(dateToIso === undefined ? {} : { date_to: dateToIso }),
    page: 1,
    limit: query.limit,
  };
  const filterSignature = JSON.stringify({
    requirementId,
    teacherId,
    dateFromIso,
    dateToIso,
    status,
  });

  useEffect(() => {
    setColumnData({});
    setVisibleByStatus({});
  }, [filterSignature]);

  async function loadMoreColumn(
    pipelineStatus: PipelineStatus,
    currentLoaded: number,
  ): Promise<void> {
    if (columnLoading !== null) return;
    const nextLimit = Math.min(currentLoaded + 10, 200);
    setColumnLoading(pipelineStatus);

    try {
      const result = await api.admin.requests.list({
        ...boardFilters,
        status: pipelineStatus,
        page: 1,
        limit: nextLimit,
      });
      setColumnData((current) => ({ ...current, [pipelineStatus]: result.items }));
      setVisibleByStatus((current) => ({
        ...current,
        [pipelineStatus]: result.items.length,
      }));
    } catch {
      snackbar.error('Could not load more cards', 'Try again.');
    } finally {
      setColumnLoading(null);
    }
  }

  const requestsQuery = useQuery({
    queryKey: ['admin', 'requests', query],
    queryFn: () => api.admin.requests.list(query),
  });

  const sendSourcedMutation = useMutation({
    mutationFn: (id: string) => api.admin.requests.sendSourced(id),
    onSuccess: async (result) => {
      snackbar.success(
        'Request sent',
        `Short code ${result.short_code}. Reply deadline ${formatIstDateTime(result.expires_at) ?? result.expires_at} IST.`,
      );
      setSelectedCard(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'requests'] });
    },
  });
  const requirementsQuery = useQuery({
    queryKey: ['requirements', 'admin', 'request-options'],
    queryFn: () => api.requirements.list({ page: 1, limit: 200 }),
    enabled: canViewRequirements,
  });
  const teachersQuery = useQuery({
    queryKey: ['admin', 'teachers', 'request-options'],
    queryFn: () =>
      api.admin.teachers.list({ approval_status: 'approved', page: 1, limit: 200 }),
    enabled: canSeeTeacherOptions,
  });

  const requirementItems = requirementsQuery.data?.items ?? [];
  const hasSelectedRequirement =
    requirementId === '' || requirementItems.some((requirement) => requirement.id === requirementId);
  const selectedRequirementQuery = useQuery({
    queryKey: ['requirements', 'admin', 'request-option', requirementId],
    queryFn: () => api.requirements.get(requirementId),
    enabled:
      canViewRequirements &&
      requirementId !== '' &&
      requirementsQuery.isSuccess &&
      !hasSelectedRequirement,
  });
  const selectedRequirement = selectedRequirementQuery.data;
  const requirementOptions =
    selectedRequirement !== undefined && !hasSelectedRequirement
      ? [...requirementItems, selectedRequirement]
      : requirementItems;
  const teacherItems = teachersQuery.data?.items ?? [];
  const optionsLoading =
    (canViewRequirements && requirementsQuery.isLoading) ||
    (canSeeTeacherOptions && teachersQuery.isLoading);
  const optionsError =
    (canViewRequirements && requirementsQuery.isError) ||
    (canSeeTeacherOptions && teachersQuery.isError);

  const items = requestsQuery.data?.items ?? [];
  const pagination = requestsQuery.data?.pagination;
  const statusCounts = requestsQuery.data?.status_counts;
  const grouped = new Map<PipelineStatus, AdminRequestCard[]>(
    pipelineStatuses.map((pipelineStatus) => [pipelineStatus, []]),
  );
  for (const card of items) {
    grouped.get(card.status)?.push(card);
  }

  function handleRequestSent(
    result: { short_code: string; expires_at: string },
    context: { requirementTitle: string; teacherName: string; teacherCode: string },
  ): void {
    setSendOpen(false);
    const teacherLabel =
      context.teacherCode === ''
        ? context.teacherName
        : `${context.teacherName} (${context.teacherCode})`;
    const deadline = formatIstDateTime(result.expires_at) ?? result.expires_at;
    snackbar.success(
      'Request sent',
      `${teacherLabel} received request ${result.short_code} for ${context.requirementTitle}. Reply deadline ${deadline} IST.`,
    );
    void queryClient.invalidateQueries({ queryKey: ['admin', 'requests'] });
    void queryClient.invalidateQueries({ queryKey: ['requirements'] });
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
              Admin
            </p>
            <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
              Requests and pipeline
            </h1>
            <p className="max-w-3xl text-base leading-7 text-ink-secondary">
              Track every teacher request across the eleven pipeline stages. Cards are read-only
              here; status changes happen through the dedicated actions.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              loading={requestsQuery.isFetching}
              leadingIcon={<RefreshCw aria-hidden="true" className="size-4" />}
              onClick={() => void requestsQuery.refetch()}
            >
              Refresh
            </Button>
            {canUsePipeline ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setBulkOpen(true)}
                >
                  Bulk source
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  leadingIcon={<Send aria-hidden="true" className="size-4" />}
                  onClick={() => setSendOpen(true)}
                >
                  Send request
                </Button>
              </>
            ) : null}
          </div>
        </header>

        <FilterPanel
          activeCount={filterCount}
          onClear={clearFilters}
          title="Filters"
          description="Narrow requests by status, requirement, teacher or date. Changes apply as you edit."
        >
            <FormField id="admin-request-filter-status" label="Status">
              <SearchableSelect
                value={status}
                onChange={(value) => {
                  setStatus(value as '' | PipelineStatus);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All statuses' },
                  ...pipelineStatuses.map((pipelineStatus) => ({
                    value: pipelineStatus,
                    label: adminStatusLabels[pipelineStatus],
                  })),
                ]}
                placeholder="All statuses"
                searchPlaceholder="Search statuses"
                emptyMessage="No statuses match your search."
              />
            </FormField>

            {canViewRequirements ? (
              <FormField
                id="admin-request-filter-requirement"
                label="Requirement"
                hint={
                  requirementsQuery.data !== undefined &&
                  requirementsQuery.data.pagination.total > requirementItems.length
                    ? `Showing first ${requirementItems.length} of ${requirementsQuery.data.pagination.total} requirements.`
                    : undefined
                }
              >
                <SearchableSelect
                  value={requirementId}
                  onChange={(value) => {
                    updateRequirementParam(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'All requirements' },
                    ...requirementOptions.map((requirement) => ({
                      value: requirement.id,
                      label: `${requirement.title ?? 'Untitled requirement'} · ${requirement.class.name} · ${requirement.subject.name}`,
                    })),
                  ]}
                  placeholder="All requirements"
                  searchPlaceholder="Search requirements"
                  emptyMessage="No requirements match your search."
                />
              </FormField>
            ) : null}

            {canSeeTeacherOptions ? (
              <FormField
                id="admin-request-filter-teacher"
                label="Teacher"
                hint={
                  teachersQuery.data !== undefined &&
                  teachersQuery.data.pagination.total > teacherItems.length
                    ? `Showing first ${teacherItems.length} of ${teachersQuery.data.pagination.total} approved teachers.`
                    : undefined
                }
              >
                <SearchableSelect
                  value={teacherId}
                  onChange={(value) => {
                    setTeacherId(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'All teachers' },
                    ...teacherItems.map((teacher) => ({
                      value: teacher.teacher_id,
                      label: `${teacher.full_name} (${teacher.teacher_code})`,
                    })),
                  ]}
                  placeholder="All teachers"
                  searchPlaceholder="Search teachers"
                  emptyMessage="No approved teachers match your search."
                />
              </FormField>
            ) : null}

            <FormField id="admin-request-filter-from" label="From date" hint="IST calendar day.">
              <DatePicker
                value={dateFrom}
                max={dateTo === '' ? undefined : dateTo}
                onChange={(value) => {
                  setDateFrom(value);
                  setPage(1);
                }}
              />
            </FormField>

            <FormField id="admin-request-filter-to" label="To date" hint="IST calendar day.">
              <DatePicker
                value={dateTo}
                min={dateFrom === '' ? undefined : dateFrom}
                onChange={(value) => {
                  setDateTo(value);
                  setPage(1);
                }}
              />
            </FormField>
        </FilterPanel>

        {optionsError ? (
          <div className="space-y-3">
            <Alert variant="warning" title="Some options could not be loaded">
              Requirement or teacher options may be incomplete. The board still shows matching
              requests.
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              loading={
                (canViewRequirements && requirementsQuery.isFetching) ||
                (canSeeTeacherOptions && teachersQuery.isFetching)
              }
              onClick={() => {
                if (canViewRequirements) {
                  void requirementsQuery.refetch();
                }
                if (canSeeTeacherOptions) {
                  void teachersQuery.refetch();
                }
              }}
            >
              Retry options
            </Button>
          </div>
        ) : null}

        {requestsQuery.isLoading ? <PageLoader label="Loading requests" /> : null}

        {requestsQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load requests">
              Refresh the page or try again.
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void requestsQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {requestsQuery.isSuccess ? (
          items.length === 0 ? (
            <div className="space-y-3">
              <Alert variant="info" title="No requests found">
                {filterCount > 0
                  ? 'No requests match these filters. Clear filters to see every request.'
                  : canUsePipeline
                    ? 'Send a requirement to an approved teacher to start the pipeline.'
                    : 'No requests are in the pipeline yet.'}
              </Alert>
              {filterCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={clearFilters}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-ink-secondary">
                Showing {items.length} of {pagination?.total ?? items.length} matching request
                {pagination?.total === 1 ? '' : 's'}. Column counts reflect loaded cards.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
                  Jump to stage
                  <select
                    aria-label="Jump to pipeline stage"
                    className="h-9 rounded-control border border-line-strong bg-surface px-2 text-sm font-semibold text-ink"
                    defaultValue=""
                    onChange={(event) => {
                      if (event.target.value !== '') {
                        jumpToStage(event.target.value);
                      }
                    }}
                  >
                    <option value="">Select stage</option>
                    {pipelineStatuses.map((stage) => (
                      <option key={stage} value={stage}>
                        {adminStatusLabels[stage]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Scroll pipeline left"
                    onClick={() => scrollBoard('left')}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Scroll pipeline right"
                    onClick={() => scrollBoard('right')}
                  >
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              </div>

              <div
                ref={boardRef}
                role="region"
                aria-label="Requests pipeline board"
                tabIndex={0}
                className="overflow-x-auto overscroll-x-contain rounded-card border border-line bg-subtle/60 p-3 [scrollbar-width:thin]"
              >
                <div className="flex min-w-max items-start gap-4">
                  {pipelineStatuses.map((pipelineStatus) => {
                    const column = columnData[pipelineStatus] ?? grouped.get(pipelineStatus) ?? [];
                    const headingId = `pipeline-column-${pipelineStatus}`;
                    const totalCount = statusCounts?.[pipelineStatus] ?? column.length;
                    const visibleCount = visibleByStatus[pipelineStatus] ?? 10;
                    const visibleCards = column.slice(0, visibleCount);
                    const hasMoreServer = column.length < totalCount;
                    const hasMoreLocal = visibleCards.length < column.length;

                    return (
                      <section
                        key={pipelineStatus}
                        aria-labelledby={headingId}
                        className={`flex w-72 shrink-0 flex-col rounded-card border border-line border-t-4 bg-subtle/70 ${stageAccent(pipelineStatus)}`}
                      >
                        <div className="flex items-center justify-between gap-2 rounded-t-[calc(var(--radius-card)-4px)] border-b border-line bg-surface px-3 py-2.5">
                          <h2 id={headingId} className="text-sm font-semibold text-ink">
                            {adminStatusLabels[pipelineStatus]}
                          </h2>
                          <span
                            className="rounded-full bg-subtle px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-secondary"
                            aria-label={`${totalCount} card${totalCount === 1 ? '' : 's'}`}
                          >
                            {totalCount}
                          </span>
                        </div>
                        <div className="flex flex-1 flex-col gap-3 p-3">
                          {column.length === 0 ? (
                            <p className="rounded-control border border-dashed border-line-strong bg-surface p-3 text-xs text-ink-muted">
                              No cards.
                            </p>
                          ) : (
                            visibleCards.map((card) => (
                              <AdminRequestCardView
                                key={card.id}
                                card={card}
                                onOpen={() => setSelectedCard(card)}
                                onSend={
                                  card.status === 'sourced'
                                    ? () => sendSourcedMutation.mutate(card.id)
                                    : undefined
                                }
                                sending={
                                  sendSourcedMutation.isPending &&
                                  sendSourcedMutation.variables === card.id
                                }
                              />
                            ))
                          )}
                          {hasMoreServer || hasMoreLocal ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              loading={columnLoading === pipelineStatus}
                              disabled={columnLoading !== null}
                              onClick={() => {
                                if (hasMoreServer) {
                                  void loadMoreColumn(pipelineStatus, column.length);
                                } else {
                                  setVisibleByStatus((current) => ({
                                    ...current,
                                    [pipelineStatus]: visibleCards.length + 10,
                                  }));
                                }
                              }}
                            >
                              Show more
                            </Button>
                          ) : null}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </div>

              {pagination !== undefined && pagination.total_pages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={page <= 1 || requestsQuery.isFetching}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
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
                    disabled={page >= pagination.total_pages || requestsQuery.isFetching}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </div>
          )
        ) : null}

        <Dialog
          open={selectedCard !== null}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedCard(null);
            }
          }}
        >
          <DialogContent
            showCloseButton={false}
            className="max-h-[85dvh] p-0 sm:max-w-2xl"
          >
            {selectedCard === null ? (
              <DialogTitle className="sr-only">Request details</DialogTitle>
            ) : (
              <>
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line p-4">
                  <div className="min-w-0">
                    <DialogTitle className="break-words">
                      {selectedCard.teacher.full_name}
                    </DialogTitle>
                    <DialogDescription className="break-words">
                      {selectedCard.teacher.teacher_code} ·{' '}
                      {contactLine(selectedCard.teacher.email, selectedCard.teacher.mobile)}
                    </DialogDescription>
                  </div>
                  <DialogClose
                    aria-label="Close request details"
                    className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
                  >
                    <X aria-hidden="true" className="size-5" />
                  </DialogClose>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <AdminRequestCardDetails card={selectedCard} />
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {canUsePipeline ? (
          <>
            <SendRequestSheet
              open={sendOpen}
              initialRequirementId={requirementId}
              requirements={requirementOptions}
              teachers={teacherItems}
              optionsLoading={optionsLoading}
              optionsError={optionsError}
              onClose={() => setSendOpen(false)}
              onSent={handleRequestSent}
            />
            <BulkSourceSheet
              open={bulkOpen}
              initialRequirement={
                requirementId === ''
                  ? null
                  : (requirementOptions.find((requirement) => requirement.id === requirementId) ??
                    selectedRequirement)
              }
              onClose={() => setBulkOpen(false)}
            />
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function AdminRequestsPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading requests" />}>
        <AdminRequestsContent />
      </Suspense>
    </RoleGuard>
  );
}
