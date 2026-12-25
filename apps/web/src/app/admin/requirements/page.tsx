'use client';

import type { RequirementListQuery, RequirementStatus, RequirementSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { StateDistrictAreaFields } from '@/components/location/state-district-fields';
import { BulkSourceSheet } from '@/components/requests/bulk-source-sheet';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';
import { requirementDate, salaryLabel } from '@/lib/requirements';

const statuses: { value: RequirementStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'closed', label: 'Closed' },
];

function AdminRequirementsContent() {
  const [status, setStatus] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [pincode, setPincode] = useState('');
  const [page, setPage] = useState(1);
  const [bulkRequirement, setBulkRequirement] = useState<RequirementSummary | null>(null);
  const { stateNameById } = useLocationNames();

  const filterCount = [stateId, districtId, pincode, status, subjectId].filter(
    (value) => value !== '',
  ).length;

  function clearFilters(): void {
    setStatus('');
    setSubjectId('');
    setStateId('');
    setDistrictId('');
    setPincode('');
    setPage(1);
  }

  const query: RequirementListQuery = {
    ...(status === '' ? {} : { status: status as RequirementStatus }),
    ...(subjectId === '' ? {} : { subject_id: subjectId }),
    ...(stateId === '' ? {} : { state_id: stateId }),
    ...(districtId === '' ? {} : { district_id: districtId }),
    ...(pincode === '' ? {} : { pincode }),
    page,
    limit: 25,
  };

  const requirementsQuery = useQuery({
    queryKey: ['requirements', 'admin', query],
    queryFn: () => api.requirements.list(query),
  });
  const schoolsQuery = useQuery({
    queryKey: ['admin', 'schools', 'names'],
    queryFn: () => api.admin.schools.list({ page: 1, limit: 200 }),
  });
  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: () => api.master.subjects(),
  });

  const schoolNames = new Map(
    (schoolsQuery.data?.items ?? []).map((school) => [school.school_id, school.name]),
  );
  const items = requirementsQuery.data?.items ?? [];
  const pagination = requirementsQuery.data?.pagination;

  return (
    <AppShell>
      <div className="space-y-8">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Admin
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            Requirements
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            Every school requirement in one list. Open and on-hold requirements can be edited;
            closed requirements stay read-only.
          </p>
        </header>

        <FilterPanel activeCount={filterCount} onClear={clearFilters}>
              <StateDistrictAreaFields
                idPrefix="requirement-filter"
                stateId={stateId}
                districtId={districtId}
                areaValue={pincode}
                allowAll
                launchedOnly={false}
                onStateChange={(value) => {
                  setStateId(value);
                  setDistrictId('');
                  setPincode('');
                  setPage(1);
                }}
                onDistrictChange={(value) => {
                  setDistrictId(value);
                  setPincode('');
                  setPage(1);
                }}
                onAreaChange={(value) => {
                  setPincode(value);
                  setPage(1);
                }}
              />
              <FormField id="requirement-filter-status" label="Status">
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
              <FormField id="requirement-filter-subject" label="Subject">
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
          <Alert variant="info" title="No requirements found">
            Try different filters.
          </Alert>
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Requirement</th>
                    <th className="px-4 py-3">Class / subject</th>
                    <th className="px-4 py-3">District</th>
                    <th className="px-4 py-3">Salary</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((requirement) => (
                    <tr key={requirement.id}>
                      <td className="px-4 py-3">
                        <Link
                          className="font-semibold text-primary underline"
                          href={`/admin/requirements/${requirement.id}/edit`}
                        >
                          {requirement.title ?? 'Untitled requirement'}
                        </Link>
                        <p className="text-xs text-ink-muted">
                          {schoolNames.get(requirement.school_id) ?? requirement.school_id} ·{' '}
                          {requirementDate(requirement.created_at)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {requirement.class.name} · {requirement.subject.name}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {formatDistrictState(
                          requirement.district.name,
                          stateNameById.get(requirement.district.state_id),
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {salaryLabel(requirement.salary_min, requirement.salary_max)}
                      </td>
                      <td className="px-4 py-3">
                        <RequirementStatusBadge status={requirement.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          {requirement.status === 'open' ? (
                            <button
                              type="button"
                              className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                              onClick={() => setBulkRequirement(requirement)}
                            >
                              Bulk source
                            </button>
                          ) : null}
                          <Link
                            className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                            href={`/admin/requests?requirement_id=${encodeURIComponent(requirement.id)}`}
                          >
                            Requests
                          </Link>
                          <Link
                            className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                            href={`/admin/requirements/${requirement.id}/edit`}
                          >
                            Edit
                          </Link>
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
                  <CardContent className="space-y-2 pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <Link
                        className="font-semibold text-primary underline"
                        href={`/admin/requirements/${requirement.id}/edit`}
                      >
                        {requirement.title ?? 'Untitled requirement'}
                      </Link>
                      <RequirementStatusBadge status={requirement.status} />
                    </div>
                    <p className="text-sm text-ink-secondary">
                      {schoolNames.get(requirement.school_id) ?? 'Unknown school'}
                    </p>
                    <p className="text-sm text-ink-secondary">
                      {requirement.class.name} · {requirement.subject.name} ·{' '}
                      {formatDistrictState(
                        requirement.district.name,
                        stateNameById.get(requirement.district.state_id),
                      )}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {requirement.number_of_teachers} seat(s) ·{' '}
                      {salaryLabel(requirement.salary_min, requirement.salary_max)} ·{' '}
                      {requirement.source_count} sent · {requirementDate(requirement.created_at)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 pt-1">
                      {requirement.status === 'open' ? (
                        <button
                          type="button"
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                          onClick={() => setBulkRequirement(requirement)}
                        >
                          Bulk source
                        </button>
                      ) : null}
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                        href={`/admin/requests?requirement_id=${encodeURIComponent(requirement.id)}`}
                      >
                        Requests
                      </Link>
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                        href={`/admin/requirements/${requirement.id}/edit`}
                      >
                        Edit
                      </Link>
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
      <BulkSourceSheet
        open={bulkRequirement !== null}
        initialRequirement={bulkRequirement}
        lockRequirement
        onClose={() => setBulkRequirement(null)}
      />
    </AppShell>
  );
}

export default function AdminRequirementsPage() {
  return (
    <RoleGuard role="admin">
      <AdminRequirementsContent />
    </RoleGuard>
  );
}
