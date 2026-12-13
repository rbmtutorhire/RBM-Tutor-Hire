'use client';

import type { AdminSchoolListQuery, SchoolSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { StateDistrictAreaFields } from '@/components/location/state-district-fields';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { api } from '@/lib/api-client';
import { useLocationNames } from '@/lib/locations';
import { REVIEW_SLA_HOURS, isReviewOverdue, reviewAgeLabel } from '@/lib/schools';
import { handleTabListKeyDown } from '@/lib/tab-keys';

const schoolViews: readonly { key: string; label: string }[] = [
  { key: 'pending', label: 'Pending review' },
  { key: 'rejected', label: 'Rejected' },
  { key: '', label: 'All schools' },
];

const submittedFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function submittedLabel(school: SchoolSummary): string {
  return school.submitted_at === null
    ? 'Not submitted'
    : submittedFormatter.format(new Date(school.submitted_at));
}

function approvalTone(status: SchoolSummary['approval_status']): string {
  if (status === 'approved') {
    return 'bg-success-soft text-success';
  }

  if (status === 'pending') {
    return 'bg-accent-soft text-accent-text';
  }

  if (status === 'rejected') {
    return 'bg-danger-soft text-danger';
  }

  return 'bg-subtle text-ink-secondary';
}

const approvalValues = ['draft', 'pending', 'approved', 'rejected'] as const;

function AdminSchoolsContent() {
  const router = useRouter();
  const params = useSearchParams();
  const preset = params.get('approval');
  const [name, setName] = useState('');
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [pincode, setPincode] = useState('');
  const [board, setBoard] = useState('');
  const [status, setStatus] = useState('');
  const [approvalStatus, setApprovalStatus] = useState(
    approvalValues.includes(preset as (typeof approvalValues)[number]) ? (preset ?? '') : '',
  );
  const [page, setPage] = useState(1);

  const filterCount = [stateId, districtId, pincode, name, board, status].filter(
    (value) => value !== '',
  ).length;

  function clearFilters(): void {
    setName('');
    setStateId('');
    setDistrictId('');
    setPincode('');
    setBoard('');
    setStatus('');
    setPage(1);
  }

  function changeApproval(next: string): void {
    setApprovalStatus(next);
    setPage(1);
    router.replace(next === '' ? '/admin/schools' : `/admin/schools?approval=${next}`, {
      scroll: false,
    });
  }

  const query: AdminSchoolListQuery = {
    ...(name.trim() === '' ? {} : { name: name.trim() }),
    ...(stateId === '' ? {} : { state_id: stateId }),
    ...(districtId === '' ? {} : { district_id: districtId }),
    ...(pincode === '' ? {} : { pincode }),
    ...(board.trim() === '' ? {} : { board: board.trim() }),
    ...(status === '' ? {} : { status: status as 'active' | 'blocked' }),
    ...(approvalStatus === ''
      ? {}
      : {
          approval_status: approvalStatus as 'draft' | 'pending' | 'approved' | 'rejected',
        }),
    page,
    limit: 25,
  };

  const schoolsQuery = useQuery({
    queryKey: ['admin', 'schools', query],
    queryFn: () => api.admin.schools.list(query),
  });
  const boardsQuery = useQuery({ queryKey: ['master', 'boards'], queryFn: api.master.boards });
  const { formatDistrict } = useLocationNames();
  const items = schoolsQuery.data?.items ?? [];
  const pagination = schoolsQuery.data?.pagination;

  return (
    <AppShell>
      <div className="space-y-8">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Admin
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">Schools</h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            Review school verification, block misuse and keep an eye on posted requirements.
          </p>
        </header>

        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label="School views"
          onKeyDown={(event) =>
            handleTabListKeyDown(
              event,
              schoolViews.map((item) => item.key),
              approvalStatus,
              changeApproval,
            )
          }
        >
          {schoolViews.map((tab) => (
            <Button
              key={tab.label}
              type="button"
              variant={approvalStatus === tab.key ? 'secondary' : 'outline'}
              role="tab"
              aria-selected={approvalStatus === tab.key}
              tabIndex={approvalStatus === tab.key ? 0 : -1}
              onClick={() => changeApproval(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {approvalStatus === 'pending' ? (
          <Alert variant="info" title="Pending queue, oldest first">
            Submissions are ordered by submit time and target a {REVIEW_SLA_HOURS}-hour review.
            Overdue rows are marked in red.
          </Alert>
        ) : null}

        {approvalStatus === 'rejected' ? (
          <Alert variant="info" title="Rejected schools">
            These schools were asked for corrections. They are not blocked, keep read access and
            can still prepare drafts; publishing stays locked until they resubmit and are approved.
          </Alert>
        ) : null}

        <FilterPanel activeCount={filterCount} onClear={clearFilters}>
              <StateDistrictAreaFields
                idPrefix="school-filter"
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
              <FormField id="school-filter-name" label="Name">
                <Input
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Partial name"
                />
              </FormField>
              <FormField id="school-filter-board" label="Board">
                <SearchableSelect
                  value={board}
                  onChange={(value) => {
                    setBoard(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Any board' },
                    ...(boardsQuery.data?.items ?? []).map((item) => ({
                      value: item.name,
                      label: item.name,
                    })),
                  ]}
                  placeholder="Any board"
                  searchPlaceholder="Search boards"
                  emptyMessage="No boards match your search."
                />
              </FormField>
              <FormField id="school-filter-account" label="Account">
                <SearchableSelect
                  value={status}
                  onChange={(value) => {
                    setStatus(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Any account' },
                    { value: 'active', label: 'Active' },
                    { value: 'blocked', label: 'Blocked' },
                  ]}
                  placeholder="Any account"
                  searchPlaceholder="Search accounts"
                  emptyMessage="No accounts match your search."
                />
              </FormField>
        </FilterPanel>

        {schoolsQuery.isLoading ? <PageLoader label="Loading schools" /> : null}

        {schoolsQuery.isError ? (
          <Alert variant="error" title="Could not load schools">
            Refresh the page and try again.
          </Alert>
        ) : null}

        {schoolsQuery.isSuccess && items.length === 0 ? (
          <Alert variant="info" title="No schools found">
            {approvalStatus === 'pending'
              ? 'There are no schools awaiting review.'
              : approvalStatus === 'rejected'
                ? 'There are no rejected schools.'
                : 'Try different filters.'}
          </Alert>
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">School</th>
                    <th className="px-4 py-3">District</th>
                    <th className="px-4 py-3">Board</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3">Review age</th>
                    <th className="px-4 py-3">Approval</th>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((school) => (
                    <tr key={school.school_id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{school.name}</p>
                        <p className="text-xs text-ink-muted">{school.school_code}</p>
                        {school.approval_status === 'rejected' &&
                        school.rejection_reason !== null ? (
                          <p className="mt-1 max-w-xs text-xs font-semibold text-danger">
                            Reason: {school.rejection_reason}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {school.district_id === null
                          ? 'Not set'
                          : formatDistrict(school.district_id)}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">{school.board ?? 'Not set'}</td>
                      <td className="px-4 py-3 text-ink-secondary">{submittedLabel(school)}</td>
                      <td className="px-4 py-3">
                        {school.submitted_at === null ? (
                          <span className="text-ink-secondary">—</span>
                        ) : (
                          <span
                            className={
                              isReviewOverdue(school.submitted_at)
                                ? 'font-semibold text-danger'
                                : 'text-ink-secondary'
                            }
                          >
                            {reviewAgeLabel(school.submitted_at)}
                            {isReviewOverdue(school.submitted_at) ? ' overdue' : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${approvalTone(school.approval_status)}`}
                        >
                          {school.approval_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            school.is_active ? 'text-success' : 'font-semibold text-danger'
                          }
                        >
                          {school.is_active ? 'Active' : 'Blocked'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          className="font-semibold text-primary underline"
                          href={`/admin/schools/${school.school_id}`}
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 lg:hidden">
              {items.map((school) => (
                <Card key={school.school_id}>
                  <CardContent className="space-y-2 pt-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link
                          className="font-semibold text-primary underline"
                          href={`/admin/schools/${school.school_id}`}
                        >
                          {school.name}
                        </Link>
                        <p className="text-xs text-ink-muted">{school.school_code}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${approvalTone(school.approval_status)}`}
                      >
                        {school.approval_status}
                      </span>
                    </div>
                    <p className="text-sm text-ink-secondary">
                      {school.district_id === null
                        ? 'District not set'
                        : formatDistrict(school.district_id)}
                    </p>
                    <p className="text-sm text-ink-secondary">{school.board ?? 'Board not set'}</p>
                    {school.approval_status === 'rejected' &&
                    school.rejection_reason !== null ? (
                      <p className="text-sm font-semibold text-danger">
                        Reason: {school.rejection_reason}
                      </p>
                    ) : null}
                    <p className="text-sm text-ink-secondary">
                      Submitted: {submittedLabel(school)}
                    </p>
                    {school.submitted_at === null ? null : (
                      <p
                        className={
                          isReviewOverdue(school.submitted_at)
                            ? 'text-sm font-semibold text-danger'
                            : 'text-sm text-ink-secondary'
                        }
                      >
                        Waiting {reviewAgeLabel(school.submitted_at)}
                        {isReviewOverdue(school.submitted_at) ? ' — overdue' : ''}
                      </p>
                    )}
                    <p
                      className={
                        school.is_active
                          ? 'text-sm text-success'
                          : 'text-sm font-semibold text-danger'
                      }
                    >
                      {school.is_active ? 'Active' : 'Blocked'}
                    </p>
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

export default function AdminSchoolsPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading schools" />}>
        <AdminSchoolsContent />
      </Suspense>
    </RoleGuard>
  );
}
