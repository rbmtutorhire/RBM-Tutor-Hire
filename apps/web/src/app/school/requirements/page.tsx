'use client';

import type { RequirementListQuery, RequirementStatus } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Plus, SearchX } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { StateDistrictFields } from '@/components/location/state-district-fields';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { SchoolStatusCard } from '@/components/school/school-status-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';
import { requirementDate, salaryLabel } from '@/lib/requirements';

const statuses: { value: RequirementStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'open', label: 'Open' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'closed', label: 'Closed' },
];

function SchoolRequirementsContent() {
  const queryClient = useQueryClient();
  const params = useSearchParams();
  const created = params.get('created');
  const [status, setStatus] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [page, setPage] = useState(1);
  const { stateNameById } = useLocationNames();
  const snackbar = useSnackbar();

  const filterCount = [stateId, districtId, status, subjectId].filter(
    (value) => value !== '',
  ).length;

  function clearFilters(): void {
    setStatus('');
    setSubjectId('');
    setStateId('');
    setDistrictId('');
    setPage(1);
  }

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const school = meQuery.data?.school;
  const blocked = school?.is_active === false;
  const verified =
    school !== undefined &&
    (school.onboarding_version === 1 || school.approval_status === 'approved');
  const canPublish = !blocked && verified;

  const query: RequirementListQuery = {
    ...(status === '' ? {} : { status: status as RequirementStatus }),
    ...(subjectId === '' ? {} : { subject_id: subjectId }),
    ...(stateId === '' ? {} : { state_id: stateId }),
    ...(districtId === '' ? {} : { district_id: districtId }),
    page,
    limit: 25,
  };

  const requirementsQuery = useQuery({
    queryKey: ['requirements', query],
    queryFn: () => api.requirements.list(query),
  });
  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: api.master.subjects,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: RequirementStatus }) =>
      api.requirements.status(id, { status: next }),
    onSuccess: async (requirement) => {
      const update =
        requirement.status === 'open'
          ? 'Requirement published and visible to the admin team.'
          : `Requirement marked ${requirement.status.replace('_', ' ')}.`;
      snackbar.success(requirement.title ?? 'Requirement updated', update);
      await queryClient.invalidateQueries({ queryKey: ['requirements'] });
    },
  });

  const items = requirementsQuery.data?.items ?? [];
  const pagination = requirementsQuery.data?.pagination;

  return (
    <AppShell>
      <div className="space-y-7">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
              School workspace
            </p>
            <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
              Requirements
            </h1>
            <p className="max-w-3xl text-base leading-7 text-ink-secondary">
              Each requirement is one subject, one class and one district. Drafts stay private;
              publishing requires an approved school and lets the admin team source teachers.
            </p>
          </div>
          {blocked ? (
            <span className="inline-flex min-h-11 w-full shrink-0 cursor-not-allowed items-center justify-center rounded-control bg-disabled-bg px-4 text-sm font-semibold text-disabled-text sm:w-auto">
              Post requirement
            </span>
          ) : (
            <Link
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm transition-colors hover:bg-accent-hover sm:w-auto"
              href="/school/requirements/new"
            >
              <Plus aria-hidden="true" className="size-4" />
              Post requirement
            </Link>
          )}
        </header>

        {school === undefined ? null : <SchoolStatusCard school={school} />}

        {created === 'open' ? (
          <Alert variant="success" title="Requirement posted">
            The requirement is live. The admin team can now source teachers for it.
          </Alert>
        ) : null}

        {created === 'draft' ? (
          <Alert variant="info" title="Saved as draft">
            Publishing unlocks once the school is approved. Open the requirement after approval to
            publish it.
          </Alert>
        ) : null}

        {statusMutation.isError ? (
          <Alert variant="error" title="Could not change the status">
            {statusMutation.error instanceof Error ? statusMutation.error.message : 'Try again.'}
          </Alert>
        ) : null}

        <FilterPanel
          activeCount={filterCount}
          title="Filter requirements"
          description="Narrow by location, status or subject."
          onClear={clearFilters}
        >
          <StateDistrictFields
            idPrefix="school-requirement-filter"
            stateId={stateId}
            districtId={districtId}
            allowAll
            onStateChange={(value) => {
              setStateId(value);
              setDistrictId('');
              setPage(1);
            }}
            onDistrictChange={(value) => {
              setDistrictId(value);
              setPage(1);
            }}
          />
          <FormField id="school-requirement-filter-status" label="Status">
            <SearchableSelect
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'Any status' },
                ...statuses.map((item) => ({ value: item.value, label: item.label })),
              ]}
              placeholder="Any status"
              searchPlaceholder="Search statuses"
              emptyMessage="No statuses match your search."
            />
          </FormField>
          <FormField id="school-requirement-filter-subject" label="Subject">
            <SearchableSelect
              value={subjectId}
              onChange={(value) => {
                setSubjectId(value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'Any subject' },
                ...(subjectsQuery.data?.items ?? []).map((subject) => ({
                  value: subject.id,
                  label: subject.name,
                })),
              ]}
              placeholder="Any subject"
              searchPlaceholder="Search subjects"
              emptyMessage="No subjects match your search."
            />
          </FormField>
        </FilterPanel>

        {requirementsQuery.isLoading ? <PageLoader label="Loading requirements" /> : null}

        {requirementsQuery.isError ? (
          <Alert variant="error" title="Could not load requirements">
            <p>Refresh the page and try again.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => void requirementsQuery.refetch()}
            >
              Try again
            </Button>
          </Alert>
        ) : null}

        {requirementsQuery.isSuccess && items.length === 0 && filterCount > 0 ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary">
                <SearchX aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-ink">
                  No requirements match these filters
                </h2>
                <p className="mt-1 text-sm leading-6 text-ink-secondary">
                  Clear one or more filters to see more of your requirements.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {requirementsQuery.isSuccess && items.length === 0 && filterCount === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary">
                <ClipboardList aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-ink">No requirements yet</h2>
                <p className="mt-1 text-sm leading-6 text-ink-secondary">
                  {blocked
                    ? 'Your account is blocked, so new requirements cannot be posted.'
                    : verified
                      ? 'Post your first requirement to start sourcing teachers.'
                      : 'Prepare a private draft now. You can publish it once the school is approved.'}
                </p>
              </div>
              {blocked ? null : (
                <Link
                  className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover sm:w-auto"
                  href="/school/requirements/new"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {verified ? 'Post a requirement' : 'Prepare a draft'}
                </Link>
              )}
            </CardContent>
          </Card>
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="hidden overflow-hidden rounded-card border border-line bg-surface shadow-[0_10px_30px_rgb(15_23_42/0.05)] lg:block">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-left text-sm">
                  <thead className="bg-subtle/80 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
                    <tr>
                      <th className="px-4 py-3">Requirement</th>
                      <th className="px-4 py-3">District</th>
                      <th className="px-4 py-3">Seats</th>
                      <th className="px-4 py-3">Salary</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {items.map((requirement) => (
                      <tr key={requirement.id} className="transition-colors hover:bg-canvas/60">
                        <td className="px-4 py-3.5">
                          <Link
                            className="break-words font-semibold text-ink hover:text-primary hover:underline"
                            href={`/school/requirements/${requirement.id}/edit`}
                          >
                            {requirement.title ?? 'Untitled requirement'}
                          </Link>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {requirement.subject.name} · {requirement.class.name}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-ink-secondary">
                          {formatDistrictState(
                            requirement.district.name,
                            stateNameById.get(requirement.district.state_id),
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-ink-secondary tabular-nums">
                          {requirement.number_of_teachers}
                        </td>
                        <td className="px-4 py-3.5 text-ink-secondary tabular-nums">
                          {salaryLabel(requirement.salary_min, requirement.salary_max)}
                        </td>
                        <td className="px-4 py-3.5">
                          <RequirementStatusBadge status={requirement.status} />
                        </td>
                        <td className="px-4 py-3.5 text-ink-secondary">
                          {requirementDate(requirement.created_at)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              aria-label={`Open pipeline for ${requirement.title ?? 'requirement'}`}
                              className="inline-flex min-h-9 items-center rounded-control bg-primary px-3 text-sm font-semibold text-ink-inverse hover:bg-primary-hover"
                              href={`/school/requirements/${requirement.id}`}
                            >
                              Pipeline
                            </Link>
                            <Link
                              className="inline-flex min-h-9 items-center rounded-control border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-subtle"
                              href={`/school/requirements/${requirement.id}/edit`}
                            >
                              Edit
                            </Link>
                            {canPublish && requirement.status === 'draft' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-9 px-3"
                                disabled={statusMutation.isPending}
                                onClick={() =>
                                  statusMutation.mutate({ id: requirement.id, next: 'open' })
                                }
                              >
                                Publish
                              </Button>
                            ) : null}
                            <Select
                              aria-label={`Change status for ${requirement.title ?? 'requirement'}`}
                              className="w-36 text-sm"
                              value={requirement.status}
                              disabled={blocked || statusMutation.isPending}
                              onChange={(event) =>
                                statusMutation.mutate({
                                  id: requirement.id,
                                  next: event.target.value as RequirementStatus,
                                })
                              }
                            >
                              {statuses.map((item) => (
                                <option
                                  key={item.value}
                                  value={item.value}
                                  disabled={item.value === 'open' && !canPublish}
                                >
                                  {item.label}
                                </option>
                              ))}
                            </Select>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid gap-4 lg:hidden">
              {items.map((requirement) => (
                <Card key={requirement.id} className="overflow-hidden">
                  <CardContent className="p-0">
                    <div className="flex items-start justify-between gap-3 p-5 pb-4">
                      <div className="min-w-0">
                        <Link
                          className="break-words font-semibold text-ink hover:text-primary hover:underline"
                          href={`/school/requirements/${requirement.id}/edit`}
                        >
                          {requirement.title ?? 'Untitled requirement'}
                        </Link>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {requirement.subject.name} · {requirement.class.name}
                        </p>
                      </div>
                      <RequirementStatusBadge status={requirement.status} />
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line/80 bg-canvas/45 px-5 py-4 text-sm">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          District
                        </dt>
                        <dd className="mt-0.5 text-ink-secondary">
                          {formatDistrictState(
                            requirement.district.name,
                            stateNameById.get(requirement.district.state_id),
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          Seats
                        </dt>
                        <dd className="mt-0.5 text-ink-secondary tabular-nums">
                          {requirement.number_of_teachers}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          Salary
                        </dt>
                        <dd className="mt-0.5 text-ink-secondary tabular-nums">
                          {salaryLabel(requirement.salary_min, requirement.salary_max)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          Created
                        </dt>
                        <dd className="mt-0.5 text-ink-secondary">
                          {requirementDate(requirement.created_at)}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">
                      <Link
                        aria-label={`Open pipeline for ${requirement.title ?? 'requirement'}`}
                        className="inline-flex min-h-11 items-center rounded-control bg-primary px-3.5 text-sm font-semibold text-ink-inverse hover:bg-primary-hover"
                        href={`/school/requirements/${requirement.id}`}
                      >
                        Pipeline
                      </Link>
                      <Link
                        className="inline-flex min-h-11 items-center rounded-control border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-subtle"
                        href={`/school/requirements/${requirement.id}/edit`}
                      >
                        Edit
                      </Link>
                      {canPublish && requirement.status === 'draft' ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({ id: requirement.id, next: 'open' })
                          }
                        >
                          Publish
                        </Button>
                      ) : null}
                      <Select
                        aria-label={`Change status for ${requirement.title ?? 'requirement'}`}
                        className="w-full sm:ml-auto sm:w-40"
                        value={requirement.status}
                        disabled={blocked || statusMutation.isPending}
                        onChange={(event) =>
                          statusMutation.mutate({
                            id: requirement.id,
                            next: event.target.value as RequirementStatus,
                          })
                        }
                      >
                        {statuses.map((item) => (
                          <option
                            key={item.value}
                            value={item.value}
                            disabled={item.value === 'open' && !canPublish}
                          >
                            {item.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        ) : null}

        {pagination !== undefined && pagination.total_pages > 1 ? (
          <nav
            aria-label="Requirements pagination"
            className="flex items-center justify-between gap-3"
          >
            <Button
              type="button"
              variant="outline"
              disabled={page <= 1}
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
              disabled={page >= pagination.total_pages}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </nav>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function SchoolRequirementsPage() {
  return (
    <RoleGuard role="school">
      <Suspense fallback={<PageLoader label="Loading requirements" />}>
        <SchoolRequirementsContent />
      </Suspense>
    </RoleGuard>
  );
}
