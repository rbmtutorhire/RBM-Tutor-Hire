'use client';

import type { AdminTeacherListQuery, TeacherSummary } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { useAuth } from '@/components/auth-provider';
import {
  RejectDialog,
  teacherBulkRejectConsequences,
  teacherRejectConsequences,
  teacherRejectTemplates,
} from '@/components/admin/reject-dialog';
import { StateDistrictAreaFields } from '@/components/location/state-district-fields';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useSnackbar } from '@/components/ui/snackbar';
import { adminHasPermission } from '@/lib/admin-permissions';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';
import { handleTabListKeyDown } from '@/lib/tab-keys';

type View = 'pending' | 'all' | 'rejected';

const teacherViews: readonly { key: View; label: string }[] = [
  { key: 'pending', label: 'Pending approvals' },
  { key: 'all', label: 'All teachers' },
  { key: 'rejected', label: 'Rejected' },
];

function viewFromParam(value: string | null): View {
  return value === 'all' || value === 'rejected' ? value : 'pending';
}

function teacherPairSummary(teacher: TeacherSummary): string {
  const classNames = new Map(teacher.classes.map((item) => [item.id, item.name]));
  const subjectNames = new Map(teacher.subjects.map((item) => [item.id, item.name]));
  const groups = new Map<string, string[]>();

  for (const pair of teacher.class_subjects) {
    const names = groups.get(pair.class_id) ?? [];
    const name = subjectNames.get(pair.subject_id);

    if (name !== undefined) {
      names.push(name);
    }

    groups.set(pair.class_id, names);
  }

  if (groups.size === 0) {
    return 'None';
  }

  return [...groups.entries()]
    .map(([classId, names]) => `${classNames.get(classId) ?? 'Unknown class'}: ${names.join(', ')}`)
    .join('; ');
}

function approvalTone(status: TeacherSummary['approval_status']): string {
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

function submittedAge(submittedAt: string | null): string {
  if (submittedAt === null) {
    return 'Not submitted';
  }

  const hours = Math.floor((Date.now() - new Date(submittedAt).getTime()) / 3_600_000);

  if (hours < 1) {
    return 'Submitted just now';
  }

  if (hours < 24) {
    return `Submitted ${hours}h ago`;
  }

  return `Submitted ${Math.floor(hours / 24)}d ago`;
}

function PendingCard({
  teacher,
  selected,
  approving,
  rejecting,
  onToggle,
  onApprove,
  onReject,
  rejectError,
}: {
  teacher: TeacherSummary;
  selected: boolean;
  approving: boolean;
  rejecting: boolean;
  rejectError?: string | null;
  onToggle: () => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [rejectingOpen, setRejectingOpen] = useState(false);
  const [reason, setReason] = useState('');
  const wasRejecting = useRef(false);
  const { stateNameById } = useLocationNames();

  useEffect(() => {
    if (rejecting) {
      wasRejecting.current = true;
      return;
    }

    if (wasRejecting.current) {
      wasRejecting.current = false;

      if (rejectError === null || rejectError === undefined) {
        setRejectingOpen(false);
        setReason('');
      }
    }
  }, [rejecting, rejectError]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-5 rounded border-line-strong"
              checked={selected}
              onChange={onToggle}
              aria-label={`Select ${teacher.full_name}`}
            />
            <div className="space-y-1">
              <Link
                className="text-lg font-semibold text-primary underline"
                href={`/admin/teachers/${teacher.teacher_id}`}
              >
                {teacher.full_name}
              </Link>
              <p className="text-sm text-ink-secondary">
                {teacher.teacher_code} · {teacher.experience_months} months experience
              </p>
              <p className="text-xs text-ink-muted">
                {submittedAge(teacher.submitted_for_review_at)}
              </p>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-ink">Contact</dt>
            <dd className="text-ink-secondary">
              {teacher.contact.mobile ?? 'No mobile'} · {teacher.contact.email}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-semibold text-ink">Subjects by class</dt>
            <dd className="text-ink-secondary">{teacherPairSummary(teacher)}</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Districts</dt>
            <dd className="text-ink-secondary">
              {teacher.districts
                .map((district) =>
                  formatDistrictState(district.name, stateNameById.get(district.state_id)),
                )
                .join('; ') || 'None'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Salary expectation</dt>
            <dd className="text-ink-secondary">INR {teacher.expected_salary}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            loading={approving}
            leadingIcon={<CheckCircle2 aria-hidden="true" className="size-4" />}
            onClick={onApprove}
          >
            Approve
          </Button>
          <Button
            type="button"
            variant="outline"
            leadingIcon={<XCircle aria-hidden="true" className="size-4" />}
            onClick={() => setRejectingOpen(true)}
          >
            Reject
          </Button>
          <Link
            className="inline-flex h-10 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
            href={`/admin/teachers/${teacher.teacher_id}`}
          >
            View detail
          </Link>
        </div>

        <RejectDialog
          open={rejectingOpen}
          targetLabel="teacher"
          name={teacher.full_name}
          reason={reason}
          onReasonChange={setReason}
          onConfirm={() => onReject(reason.trim())}
          onCancel={() => {
            setRejectingOpen(false);
            setReason('');
          }}
          templates={teacherRejectTemplates}
          consequences={teacherRejectConsequences}
          loading={rejecting}
          error={rejectError ?? null}
        />
      </CardContent>
    </Card>
  );
}

function AdminTeachersContent() {
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const { stateNameById } = useLocationNames();
  const { user } = useAuth();
  const admin = user?.role === 'admin' ? user.admin : undefined;
  const canSeeAllTeachers = adminHasPermission(admin, 'teachers');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const viewParam = searchParams.get('view');
  const [requestedView, setRequestedView] = useState<View>(() => viewFromParam(viewParam));
  const view: View = canSeeAllTeachers ? requestedView : 'pending';
  const visibleViews = canSeeAllTeachers
    ? teacherViews
    : teacherViews.filter((item) => item.key === 'pending');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [homePincode, setHomePincode] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [experienceLevelId, setExperienceLevelId] = useState('');
  const [status, setStatus] = useState('');
  const [approvalStatus, setApprovalStatus] = useState('');
  const [submittedBefore, setSubmittedBefore] = useState('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkRejectOpen, setBulkRejectOpen] = useState(false);
  const [bulkReason, setBulkReason] = useState('');
  const previousViewParam = useRef(viewParam);

  useEffect(() => {
    if (!canSeeAllTeachers && viewParam !== 'pending') {
      previousViewParam.current = 'pending';
      setRequestedView('pending');
      router.replace(`${pathname}?view=pending`, { scroll: false });
      return;
    }

    if (previousViewParam.current === viewParam) {
      return;
    }

    previousViewParam.current = viewParam;
    setRequestedView(viewFromParam(viewParam));
    setPage(1);
    setSelectedIds([]);
  }, [viewParam, canSeeAllTeachers, pathname, router]);

  function selectView(next: View): void {
    if (!canSeeAllTeachers && next !== 'pending') {
      return;
    }

    setRequestedView(next);
    setPage(1);
    setSelectedIds([]);
    previousViewParam.current = next;

    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set('view', next);
    router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
  }

  const filterCount =
    [stateId, districtId, homePincode].filter((value) => value !== '').length +
    (view === 'pending'
      ? 0
      : [name, mobile, subjectId, classId, experienceLevelId, status, submittedBefore].filter(
          (value) => value !== '',
        ).length + (view === 'all' && approvalStatus !== '' ? 1 : 0));

  function clearFilters(): void {
    setName('');
    setMobile('');
    setStateId('');
    setDistrictId('');
    setHomePincode('');
    setSubjectId('');
    setClassId('');
    setExperienceLevelId('');
    setStatus('');
    setApprovalStatus('');
    setSubmittedBefore('');
    setPage(1);
  }

  const locationQuery: Pick<AdminTeacherListQuery, 'state_id' | 'district_id' | 'home_pincode'> = {
    ...(stateId === '' ? {} : { state_id: stateId }),
    ...(districtId === '' ? {} : { district_id: districtId }),
    ...(homePincode === '' ? {} : { home_pincode: homePincode }),
  };

  const query: AdminTeacherListQuery =
    view === 'pending'
      ? {
          approval_status: 'pending',
          sort: 'submitted_for_review_at:asc',
          page: 1,
          limit: 200,
          ...locationQuery,
        }
      : {
          ...locationQuery,
          ...(name.trim() === '' ? {} : { name: name.trim() }),
          ...(mobile.trim() === '' ? {} : { mobile: mobile.trim() }),
          ...(subjectId === '' ? {} : { subject_id: subjectId }),
          ...(classId === '' ? {} : { class_id: classId }),
          ...(experienceLevelId === '' ? {} : { experience_level_id: experienceLevelId }),
          ...(status === '' ? {} : { status: status as 'inactive' | 'active' | 'suspended' }),
          ...(view === 'rejected'
            ? { approval_status: 'rejected' as const }
            : approvalStatus === ''
              ? {}
              : {
                  approval_status: approvalStatus as 'draft' | 'pending' | 'approved' | 'rejected',
                }),
          ...(submittedBefore === ''
            ? {}
            : { submitted_before: new Date(submittedBefore).toISOString() }),
          page,
          limit: 25,
        };

  const teachersQuery = useQuery({
    queryKey: ['admin', 'teachers', view, query],
    queryFn: () => api.admin.teachers.list(query),
  });

  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: api.master.subjects,
  });
  const classesQuery = useQuery({ queryKey: ['master', 'classes'], queryFn: api.master.classes });
  const classSubjectsQuery = useQuery({
    queryKey: ['master', 'class-subjects'],
    queryFn: api.master.classSubjects,
  });
  const experienceLevelsQuery = useQuery({
    queryKey: ['master', 'experience-levels'],
    queryFn: api.master.experienceLevels,
  });
  const allowedSubjectIds = new Set(
    (classSubjectsQuery.data?.items ?? [])
      .filter((mapping) => mapping.class_id === classId)
      .map((mapping) => mapping.subject_id),
  );
  const visibleSubjects = (subjectsQuery.data?.items ?? []).filter(
    (subject) => classId === '' || allowedSubjectIds.has(subject.id),
  );

  const approveMutation = useMutation({
    mutationFn: (id: string) => api.admin.teachers.approve(id),
    onSuccess: async (teacher) => {
      snackbar.success('Teacher approved', `${teacher.full_name} can now be requested.`);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'teachers'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.admin.teachers.reject(id, { reason }),
    onSuccess: async (teacher) => {
      snackbar.warning('Teacher rejected', `${teacher.full_name} was asked for corrections.`);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'teachers'] });
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (action: 'approve' | 'reject') =>
      api.admin.teachers.bulk({
        action,
        teacher_ids: selectedIds,
        ...(action === 'reject' ? { reason: bulkReason.trim() } : {}),
      }),
    onSuccess: async (result) => {
      const failed = result.results.filter((item) => item.status === 'failed');
      const updated = result.results.length - failed.length;
      const description = `${updated} updated${failed.length === 0 ? '.' : `; ${failed.length} failed.`}`;

      if (failed.length === 0) {
        snackbar.success('Bulk action complete', description);
      } else {
        snackbar.warning('Bulk action partly failed', description);
      }

      setSelectedIds([]);
      setBulkRejectOpen(false);
      setBulkReason('');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'teachers'] });
    },
  });

  const error = approveMutation.error ?? rejectMutation.error ?? bulkMutation.error;
  const items = teachersQuery.data?.items ?? [];

  function toggleSelected(id: string): void {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  return (
    <AppShell>
      <div className="space-y-8">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Admin
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            {canSeeAllTeachers ? 'Teachers' : 'Pending teachers'}
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            {canSeeAllTeachers
              ? 'Review pending submissions or search the teacher pool. Only approved, active teachers can be requested.'
              : 'Review teacher submissions waiting for approval or rejection.'}
          </p>
        </header>

        {error !== null ? (
          <Alert variant="error" title="Action failed">
            {error instanceof Error ? error.message : 'Try again.'}
          </Alert>
        ) : null}

        {canSeeAllTeachers ? (
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Teacher views"
            onKeyDown={(event) =>
              handleTabListKeyDown(
                event,
                visibleViews.map((item) => item.key),
                view,
                (next) => {
                  selectView(next);
                },
              )
            }
          >
            {visibleViews.map((tab) => (
              <Button
                key={tab.key}
                type="button"
                variant={view === tab.key ? 'secondary' : 'outline'}
                role="tab"
                aria-selected={view === tab.key}
                tabIndex={view === tab.key ? 0 : -1}
                onClick={() => {
                  selectView(tab.key);
                }}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        ) : null}

        {view === 'rejected' ? (
          <Alert variant="info" title="Rejected teachers">
            These teachers were asked to correct their profile. They keep access and can resubmit
            through onboarding; they are not requestable until an admin approves the resubmission.
          </Alert>
        ) : null}

        {view === 'pending' && items.length > 0 ? (
          <Card>
            <CardContent className="space-y-3 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-ink">{selectedIds.length} selected</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSelectedIds(
                        selectedIds.length === items.length
                          ? []
                          : items.map((teacher) => teacher.teacher_id),
                      )
                    }
                  >
                    {selectedIds.length === items.length ? 'Clear selection' : 'Select all'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    loading={bulkMutation.isPending}
                    disabled={selectedIds.length === 0}
                    onClick={() => bulkMutation.mutate('approve')}
                  >
                    Approve selected
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={selectedIds.length === 0}
                    onClick={() => setBulkRejectOpen(true)}
                  >
                    Reject selected
                  </Button>
                </div>
              </div>
              {bulkRejectOpen ? (
                <RejectDialog
                  open={bulkRejectOpen}
                  targetLabel="selected teachers"
                  name={`${selectedIds.length} selected teacher${selectedIds.length === 1 ? '' : 's'}`}
                  reason={bulkReason}
                  onReasonChange={setBulkReason}
                  onConfirm={() => bulkMutation.mutate('reject')}
                  onCancel={() => {
                    setBulkRejectOpen(false);
                    setBulkReason('');
                  }}
                  templates={teacherRejectTemplates}
                  consequences={teacherBulkRejectConsequences}
                  loading={bulkMutation.isPending}
                  error={bulkMutation.error instanceof Error ? bulkMutation.error.message : null}
                />
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <FilterPanel activeCount={filterCount} onClear={clearFilters}>
              <StateDistrictAreaFields
                idPrefix="teacher-filter"
                stateId={stateId}
                districtId={districtId}
                areaValue={homePincode}
                allowAll
                launchedOnly={false}
                onStateChange={(value) => {
                  setStateId(value);
                  setDistrictId('');
                  setHomePincode('');
                  setPage(1);
                }}
                onDistrictChange={(value) => {
                  setDistrictId(value);
                  setHomePincode('');
                  setPage(1);
                }}
                onAreaChange={(value) => {
                  setHomePincode(value);
                  setPage(1);
                }}
              />

              {view !== 'pending' ? (
                <>
                  <FormField id="teacher-filter-name" label="Name">
                    <Input
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value);
                        setPage(1);
                      }}
                      placeholder="Partial name"
                    />
                  </FormField>
                  <FormField id="teacher-filter-mobile" label="Mobile">
                    <Input
                      inputMode="numeric"
                      value={mobile}
                      onChange={(event) => {
                        setMobile(event.target.value);
                        setPage(1);
                      }}
                      placeholder="Partial or exact"
                    />
                  </FormField>
                  <FormField id="teacher-filter-class" label="Class">
                    <SearchableSelect
                      value={classId}
                      onChange={(nextClassId) => {
                        const nextAllowed = new Set(
                          (classSubjectsQuery.data?.items ?? [])
                            .filter((mapping) => mapping.class_id === nextClassId)
                            .map((mapping) => mapping.subject_id),
                        );

                        setClassId(nextClassId);
                        if (!nextAllowed.has(subjectId)) {
                          setSubjectId('');
                        }
                        setPage(1);
                      }}
                      options={[
                        { value: '', label: 'Any class' },
                        ...(classesQuery.data?.items ?? []).map((item) => ({
                          value: item.id,
                          label: item.name,
                        })),
                      ]}
                      placeholder="Any class"
                      searchPlaceholder="Search classes"
                      emptyMessage="No classes match your search."
                    />
                  </FormField>
                  <FormField id="teacher-filter-subject" label="Subject">
                    <SearchableSelect
                      value={subjectId}
                      disabled={classId === ''}
                      onChange={(value) => {
                        setSubjectId(value);
                        setPage(1);
                      }}
                      options={
                        classId === ''
                          ? []
                          : [
                              { value: '', label: 'Any subject' },
                              ...visibleSubjects.map((subject) => ({
                                value: subject.id,
                                label: subject.name,
                              })),
                            ]
                      }
                      placeholder={classId === '' ? 'Select a class first' : 'Any subject'}
                      searchPlaceholder="Search subjects"
                      emptyMessage="No subjects match your search."
                    />
                  </FormField>
                  <FormField
                    id="teacher-filter-experience"
                    label="Experience"
                    error={
                      experienceLevelsQuery.isError ? 'Could not load experience levels.' : undefined
                    }
                  >
                    <SearchableSelect
                      value={experienceLevelId}
                      disabled={experienceLevelsQuery.isPending}
                      onChange={(value) => {
                        setExperienceLevelId(value);
                        setPage(1);
                      }}
                      options={[
                        { value: '', label: 'Any experience' },
                        ...(experienceLevelsQuery.data?.items ?? []).map((item) => ({
                          value: item.id,
                          label: item.name,
                        })),
                      ]}
                      placeholder={
                        experienceLevelsQuery.isPending
                          ? 'Loading experience levels'
                          : 'Any experience'
                      }
                      searchPlaceholder="Search experience levels"
                      emptyMessage="No experience levels match your search."
                    />
                  </FormField>
                  <FormField id="teacher-filter-status" label="Account status">
                    <SearchableSelect
                      value={status}
                      onChange={(value) => {
                        setStatus(value);
                        setPage(1);
                      }}
                      options={[
                        { value: '', label: 'Any status' },
                        { value: 'active', label: 'Active' },
                        { value: 'inactive', label: 'Inactive' },
                        { value: 'suspended', label: 'Suspended' },
                      ]}
                      placeholder="Any status"
                      searchPlaceholder="Search statuses"
                      emptyMessage="No statuses match your search."
                    />
                  </FormField>
                  {view === 'all' ? (
                    <FormField id="teacher-filter-approval" label="Approval">
                      <SearchableSelect
                        value={approvalStatus}
                        onChange={(value) => {
                          setApprovalStatus(value);
                          setPage(1);
                        }}
                        options={[
                          { value: '', label: 'Any approval' },
                          { value: 'draft', label: 'Draft' },
                          { value: 'pending', label: 'Pending' },
                          { value: 'approved', label: 'Approved' },
                          { value: 'rejected', label: 'Rejected' },
                        ]}
                        placeholder="Any approval"
                        searchPlaceholder="Search approvals"
                        emptyMessage="No approvals match your search."
                      />
                    </FormField>
                  ) : null}
                  <FormField id="teacher-filter-submitted" label="Submitted before">
                    <Input
                      type="date"
                      value={submittedBefore}
                      onChange={(event) => {
                        setSubmittedBefore(event.target.value);
                        setPage(1);
                      }}
                    />
                  </FormField>
                </>
              ) : null}
        </FilterPanel>

        {teachersQuery.isLoading ? <PageLoader label="Loading teachers" /> : null}

        {teachersQuery.isError ? (
          <Alert variant="error" title="Could not load teachers">
            Refresh the page and try again.
          </Alert>
        ) : null}

        {teachersQuery.isSuccess && items.length === 0 ? (
          <Alert variant="info" title="No teachers found">
            {view === 'pending'
              ? 'There are no pending submissions.'
              : view === 'rejected'
                ? 'There are no rejected teachers.'
                : 'Try different filters.'}
          </Alert>
        ) : null}

        {view === 'pending' ? (
          <div className="grid gap-5">
            {items.map((teacher) => (
              <PendingCard
                key={teacher.teacher_id}
                teacher={teacher}
                selected={selectedIds.includes(teacher.teacher_id)}
                approving={
                  approveMutation.isPending && approveMutation.variables === teacher.teacher_id
                }
                rejecting={
                  rejectMutation.isPending && rejectMutation.variables?.id === teacher.teacher_id
                }
                rejectError={
                  rejectMutation.variables?.id === teacher.teacher_id &&
                  rejectMutation.error instanceof Error
                    ? rejectMutation.error.message
                    : null
                }
                onToggle={() => toggleSelected(teacher.teacher_id)}
                onApprove={() => approveMutation.mutate(teacher.teacher_id)}
                onReject={(reason) => rejectMutation.mutate({ id: teacher.teacher_id, reason })}
              />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Teacher</th>
                    <th className="px-4 py-3">Subjects by class</th>
                    <th className="px-4 py-3">Districts</th>
                    <th className="px-4 py-3">Approval</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((teacher) => (
                    <tr key={teacher.teacher_id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{teacher.full_name}</p>
                        <p className="text-xs text-ink-muted">{teacher.teacher_code}</p>
                        {teacher.approval_status === 'rejected' &&
                        teacher.rejection_reason !== null ? (
                          <p className="mt-1 max-w-xs text-xs font-semibold text-danger">
                            Reason: {teacher.rejection_reason}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {teacherPairSummary(teacher)}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {teacher.districts
                          .map((district) =>
                            formatDistrictState(
                              district.name,
                              stateNameById.get(district.state_id),
                            ),
                          )
                          .join('; ') || 'None'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${approvalTone(teacher.approval_status)}`}
                        >
                          {teacher.approval_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">{teacher.account_status}</td>
                      <td className="px-4 py-3">
                        <Link
                          className="font-semibold text-primary underline"
                          href={`/admin/teachers/${teacher.teacher_id}`}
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
              {items.map((teacher) => (
                <Card key={teacher.teacher_id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link
                          className="font-semibold text-primary underline"
                          href={`/admin/teachers/${teacher.teacher_id}`}
                        >
                          {teacher.full_name}
                        </Link>
                        <p className="text-xs text-ink-muted">{teacher.teacher_code}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${approvalTone(teacher.approval_status)}`}
                      >
                        {teacher.approval_status}
                      </span>
                    </div>
                    <p className="text-sm text-ink-secondary">{teacherPairSummary(teacher)}</p>
                    <p className="text-sm text-ink-secondary">
                      {teacher.districts
                        .map((district) =>
                          formatDistrictState(district.name, stateNameById.get(district.state_id)),
                        )
                        .join('; ') || 'No districts'}
                    </p>
                    {teacher.approval_status === 'rejected' &&
                    teacher.rejection_reason !== null ? (
                      <p className="text-sm font-semibold text-danger">
                        Reason: {teacher.rejection_reason}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>

            {teachersQuery.data !== undefined && teachersQuery.data.pagination.total_pages > 1 ? (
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
                  Page {teachersQuery.data.pagination.page} of{' '}
                  {teachersQuery.data.pagination.total_pages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={page >= teachersQuery.data.pagination.total_pages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function AdminTeachersPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading teachers" />}>
        <AdminTeachersContent />
      </Suspense>
    </RoleGuard>
  );
}
