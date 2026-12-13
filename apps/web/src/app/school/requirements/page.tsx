'use client';

import type { RequirementListQuery, RequirementStatus } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { StateDistrictFields } from '@/components/location/state-district-fields';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { SchoolStatusBanner } from '@/components/school/school-status-banner';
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
      <div className="space-y-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-3">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
              School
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
            <span className="inline-flex h-11 cursor-not-allowed items-center rounded-control bg-disabled-bg px-4 text-sm font-semibold text-disabled-text">
              Post requirement
            </span>
          ) : (
            <Link
              className="inline-flex h-11 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover"
              href="/school/requirements/new"
            >
              <Plus aria-hidden="true" className="size-4" />
              Post requirement
            </Link>
          )}
        </header>

        {school === undefined ? null : <SchoolStatusBanner school={school} />}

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

        <FilterPanel activeCount={filterCount} onClear={clearFilters}>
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
            Refresh the page and try again.
          </Alert>
        ) : null}

        {requirementsQuery.isSuccess && items.length === 0 ? (
          <Alert variant="info" title="No requirements yet">
            {blocked
              ? 'Your account is blocked, so new requirements cannot be posted.'
              : 'Post your first requirement to start sourcing teachers.'}
          </Alert>
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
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
                    <tr key={requirement.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">
                          {requirement.title ?? 'Untitled requirement'}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {requirement.subject.name} · {requirement.class.name}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {formatDistrictState(
                          requirement.district.name,
                          stateNameById.get(requirement.district.state_id),
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {requirement.number_of_teachers}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {salaryLabel(requirement.salary_min, requirement.salary_max)}
                      </td>
                      <td className="px-4 py-3">
                        <RequirementStatusBadge status={requirement.status} />
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {requirementDate(requirement.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-2">
                          <Link
                            className="font-semibold text-primary underline"
                            href={`/school/requirements/${requirement.id}/edit`}
                          >
                            Edit
                          </Link>
                          {canPublish && requirement.status === 'draft' ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-9 px-3 text-sm"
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
                            className="h-9 text-sm"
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

            <div className="grid gap-4 lg:hidden">
              {items.map((requirement) => (
                <Card key={requirement.id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">
                          {requirement.title ?? 'Untitled requirement'}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {requirement.subject.name} · {requirement.class.name}
                        </p>
                      </div>
                      <RequirementStatusBadge status={requirement.status} />
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="font-semibold text-ink">District</dt>
                        <dd className="text-ink-secondary">
                          {formatDistrictState(
                            requirement.district.name,
                            stateNameById.get(requirement.district.state_id),
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-ink">Seats</dt>
                        <dd className="text-ink-secondary">{requirement.number_of_teachers}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-ink">Salary</dt>
                        <dd className="text-ink-secondary">
                          {salaryLabel(requirement.salary_min, requirement.salary_max)}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-ink">Created</dt>
                        <dd className="text-ink-secondary">
                          {requirementDate(requirement.created_at)}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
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
                        className="max-w-40"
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
          <div className="flex items-center justify-between gap-3">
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
          </div>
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
