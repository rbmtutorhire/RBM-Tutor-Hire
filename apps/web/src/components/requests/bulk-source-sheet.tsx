'use client';

import type {
  AdminRequestCard,
  AdminTeacherListQuery,
  PipelineStatus,
  RequirementSummary,
  TeacherSummary,
} from '@rbm/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { useStateDistrictOptions } from '@/components/location/state-district-fields';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SearchableMultiSelect } from '@/components/ui/searchable-multi-select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useSnackbar } from '@/components/ui/snackbar';
import { ApiError, api } from '@/lib/api-client';
import {
  adminStatusLabels,
  contactLine,
  formatIstDateTime,
} from '@/lib/requests';
import {
  fetchRequirementHistory,
  requirementHistoryKey,
} from '@/lib/request-history';

interface BulkSourceSheetProps {
  open: boolean;
  initialRequirement?: RequirementSummary | null;
  lockRequirement?: boolean;
  onClose: () => void;
}

type BulkSourceStage = 'select' | 'confirm' | 'results';
type BulkResultStatus = 'sent' | 'skipped' | 'failed';

interface BulkResult {
  teacherId: string;
  teacherName: string;
  teacherCode: string;
  status: BulkResultStatus;
  message: string;
  shortCode?: string;
  expiresAt?: string;
}

const teacherPageSize = 50;
const pincodePattern = /^\d{6}$/;

function experienceLevelIdByName(
  name: string,
  items: readonly { id: string; name: string }[] | undefined,
): string | undefined {
  if (items === undefined) return undefined;
  return items.find((item) => item.name === name)?.id ?? '';
}

function requirementLabel(requirement: RequirementSummary): string {
  return `${requirement.title ?? 'Untitled requirement'} - ${requirement.class.name} - ${requirement.subject.name}`;
}

function bulkSendError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return 'Could not send this request. Try again.';
  }

  switch (error.code) {
    case 'ALREADY_REQUESTED':
      return 'Already has a live request for this requirement.';
    case 'SCHOOL_NOT_VERIFIED':
      return 'The school is not verified.';
    case 'TEACHER_NOT_APPROVED':
      return 'This teacher is not approved.';
    case 'TEACHER_DELETED':
      return 'This teacher account was deleted.';
    case 'AGREEMENT_REQUIRED':
      return 'This teacher has not accepted the current agreement.';
    case 'REQUIREMENT_CLOSED':
      return 'The requirement is not open.';
    case 'NOT_FOUND':
      return 'Teacher or requirement was not found.';
    case 'VALIDATION_ERROR':
      return error.message;
    default:
      return error.message;
  }
}

function pluralRequests(count: number): string {
  return count === 1 ? 'request' : 'requests';
}

function pluralTeachers(count: number): string {
  return count === 1 ? 'teacher' : 'teachers';
}

export function BulkSourceSheet({
  open,
  initialRequirement = null,
  lockRequirement = false,
  onClose,
}: BulkSourceSheetProps) {
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();

  const [stage, setStage] = useState<BulkSourceStage>('select');
  const [requirementId, setRequirementId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [stateId, setStateId] = useState('');
  const [districtIds, setDistrictIds] = useState<string[]>([]);
  const [experienceLevelId, setExperienceLevelId] = useState('');
  const [pendingExperienceRequirement, setPendingExperienceRequirement] = useState<
    string | null
  >(null);
  const [homePincode, setHomePincode] = useState('');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [page, setPage] = useState(1);
  const [selectedTeachers, setSelectedTeachers] = useState<Map<string, TeacherSummary>>(
    () => new Map(),
  );
  const [results, setResults] = useState<BulkResult[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const initialRequirementId =
    initialRequirement?.status === 'open' ? initialRequirement.id : '';
  const experienceLevelsQuery = useQuery({
    queryKey: ['master', 'experience-levels'],
    queryFn: api.master.experienceLevels,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;

    const initial = initialRequirement?.status === 'open' ? initialRequirement : null;

    setStage('select');
    setRequirementId(initial?.id ?? '');
    setSubjectId(initial?.subject.id ?? '');
    setClassId(initial?.class.id ?? '');
    setStateId(initial?.district.state_id ?? '');
    setDistrictIds(initial === null ? [] : [initial.district.id]);
    const requiredExperience = initial?.experience_required ?? null;
    const matchedExperience =
      requiredExperience === null
        ? ''
        : experienceLevelIdByName(
            requiredExperience,
            experienceLevelsQuery.data?.items,
          );
    setExperienceLevelId(matchedExperience ?? '');
    setPendingExperienceRequirement(
      matchedExperience === undefined ? requiredExperience : null,
    );
    setHomePincode('');
    setName('');
    setMobile('');
    setPage(1);
    setSelectedTeachers(new Map());
    setResults([]);
    setSendError(null);
    setSending(false);
    setProgress({ completed: 0, total: 0 });
  }, [open, initialRequirementId]);

  useEffect(() => {
    if (!open || pendingExperienceRequirement === null) return;

    const items = experienceLevelsQuery.data?.items;
    if (items === undefined) return;

    const match = items.find((item) => item.name === pendingExperienceRequirement);
    setExperienceLevelId(match?.id ?? '');
    setPendingExperienceRequirement(null);
    setPage(1);
  }, [experienceLevelsQuery.data, open, pendingExperienceRequirement]);

  const requirementsQuery = useQuery({
    queryKey: ['requirements', 'admin', 'bulk-source-options'],
    queryFn: () => api.requirements.list({ status: 'open', page: 1, limit: 200 }),
    enabled: open && !lockRequirement,
  });

  const openRequirements = useMemo(() => {
    const items = requirementsQuery.data?.items ?? [];

    if (
      initialRequirement !== null &&
      initialRequirement.status === 'open' &&
      !items.some((requirement) => requirement.id === initialRequirement.id)
    ) {
      return [initialRequirement, ...items];
    }

    return items;
  }, [initialRequirement, requirementsQuery.data?.items]);

  const selectedRequirement = useMemo(
    () =>
      requirementId === ''
        ? null
        : (openRequirements.find((requirement) => requirement.id === requirementId) ??
          (initialRequirement?.id === requirementId ? initialRequirement : null)),
    [initialRequirement, openRequirements, requirementId],
  );

  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: api.master.subjects,
    enabled: open,
  });
  const classesQuery = useQuery({
    queryKey: ['master', 'classes'],
    queryFn: api.master.classes,
    enabled: open,
  });

  const historyKey = useMemo(() => requirementHistoryKey(requirementId), [requirementId]);
  const historyQuery = useQuery({
    queryKey: historyKey,
    queryFn: () => fetchRequirementHistory(requirementId),
    enabled: open && requirementId !== '',
  });

  const existingRequestsByTeacher = useMemo(() => {
    const map = new Map<string, PipelineStatus>();

    for (const request of historyQuery.data ?? []) {
      map.set(request.teacher.id, request.status);
    }

    return map;
  }, [historyQuery.data]);

  const historyReady = historyQuery.isSuccess && !historyQuery.isFetching;

  useEffect(() => {
    if (!historyReady) return;

    setSelectedTeachers((current) => {
      let changed = false;
      const next = new Map(current);

      for (const teacherId of current.keys()) {
        if (existingRequestsByTeacher.has(teacherId)) {
          next.delete(teacherId);
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [existingRequestsByTeacher, historyReady]);

  const trimmedName = name.trim();
  const trimmedMobile = mobile.trim();
  const trimmedPincode = homePincode.trim();
  const pincodeValid = trimmedPincode === '' || pincodePattern.test(trimmedPincode);
  const experienceMatchPending =
    pendingExperienceRequirement !== null && !experienceLevelsQuery.isError;
  const canBrowseTeachers =
    requirementId !== '' && pincodeValid && !experienceMatchPending;
  const { stateOptions, districtOptions, districtsLoading, statesLoading } =
    useStateDistrictOptions(stateId);

  const teacherQuery: AdminTeacherListQuery = {
    approval_status: 'approved',
    page,
    limit: teacherPageSize,
    ...(trimmedName === '' ? {} : { name: trimmedName }),
    ...(trimmedMobile === '' ? {} : { mobile: trimmedMobile }),
    ...(stateId === '' ? {} : { state_id: stateId }),
    ...(districtIds.length === 0 ? {} : { district_ids: districtIds }),
    ...(subjectId === '' ? {} : { subject_id: subjectId }),
    ...(classId === '' ? {} : { class_id: classId }),
    ...(experienceLevelId === '' ? {} : { experience_level_id: experienceLevelId }),
    ...(pincodeValid && trimmedPincode !== '' ? { home_pincode: trimmedPincode } : {}),
  };

  const teachersQuery = useQuery({
    queryKey: ['admin', 'teachers', 'bulk-source', teacherQuery],
    queryFn: () => api.admin.teachers.list(teacherQuery),
    enabled: open && canBrowseTeachers,
  });

  const teacherItems = teachersQuery.data?.items ?? [];
  const pagination = teachersQuery.data?.pagination;
  const selectableOnPage = teacherItems.filter(
    (teacher) => !existingRequestsByTeacher.has(teacher.teacher_id),
  ).length;
  const selectedCount = selectedTeachers.size;
  const selectionDisabled = !historyReady;

  function applyRequirementExperience(requirement: RequirementSummary | null): void {
    const requiredExperience = requirement?.experience_required ?? null;

    if (requiredExperience === null) {
      setExperienceLevelId('');
      setPendingExperienceRequirement(null);
      return;
    }

    const matchedExperience = experienceLevelIdByName(
      requiredExperience,
      experienceLevelsQuery.data?.items,
    );
    setExperienceLevelId(matchedExperience ?? '');
    setPendingExperienceRequirement(matchedExperience === undefined ? requiredExperience : null);
  }

  function resetTeacherFilters(): void {
    setSubjectId(selectedRequirement?.subject.id ?? '');
    setClassId(selectedRequirement?.class.id ?? '');
    setStateId(selectedRequirement?.district.state_id ?? '');
    setPendingExperienceRequirement(null);
    setDistrictIds(selectedRequirement === null ? [] : [selectedRequirement.district.id]);
    applyRequirementExperience(selectedRequirement);
    setHomePincode('');
    setName('');
    setMobile('');
    setPage(1);
  }

  function handleRequirementChange(value: string): void {
    setRequirementId(value);
    setSelectedTeachers(new Map());
    setStage('select');
    setResults([]);
    setSendError(null);
    setPage(1);

    const nextRequirement =
      openRequirements.find((requirement) => requirement.id === value) ?? null;

    if (nextRequirement !== null) {
      setSubjectId(nextRequirement.subject.id);
      setClassId(nextRequirement.class.id);
      setStateId(nextRequirement.district.state_id);
      setDistrictIds([nextRequirement.district.id]);
      setHomePincode('');
      setName('');
      setMobile('');
    } else {
      setSubjectId('');
      setClassId('');
      setStateId('');
      setDistrictIds([]);
      setHomePincode('');
      setName('');
      setMobile('');
    }

    applyRequirementExperience(nextRequirement);
  }

  function toggleTeacher(teacher: TeacherSummary): void {
    if (!historyReady || existingRequestsByTeacher.has(teacher.teacher_id)) return;

    setSelectedTeachers((current) => {
      const next = new Map(current);

      if (next.has(teacher.teacher_id)) {
        next.delete(teacher.teacher_id);
      } else {
        next.set(teacher.teacher_id, teacher);
      }

      return next;
    });
  }

  function selectPage(): void {
    if (!historyReady) return;

    setSelectedTeachers((current) => {
      const next = new Map(current);

      for (const teacher of teacherItems) {
        if (!existingRequestsByTeacher.has(teacher.teacher_id)) {
          next.set(teacher.teacher_id, teacher);
        }
      }

      return next;
    });
  }

  function handleClose(): void {
    if (sending) return;
    onClose();
  }

  function handleReset(): void {
    if (sending) return;

    if (stage === 'results') {
      onClose();
      return;
    }

    if (stage === 'confirm') {
      setSendError(null);
      setStage('select');
      return;
    }

    setSelectedTeachers(new Map());
    setPage(1);
    resetTeacherFilters();
  }

  async function handleSend(): Promise<void> {
    if (sending || requirementId === '') return;

    setSending(true);
    setSendError(null);

    let latestHistory: AdminRequestCard[];

    try {
      latestHistory = await fetchRequirementHistory(requirementId);
      queryClient.setQueryData(requirementHistoryKey(requirementId), latestHistory);
    } catch {
      setSendError('Could not verify existing requests. Nothing was sent. Try again.');
      setSending(false);
      return;
    }

    const latestExisting = new Set(latestHistory.map((request) => request.teacher.id));
    const selectedList = Array.from(selectedTeachers.values());
    const batchResults: BulkResult[] = [];
    const sendable: TeacherSummary[] = [];

    for (const teacher of selectedList) {
      if (latestExisting.has(teacher.teacher_id)) {
        batchResults.push({
          teacherId: teacher.teacher_id,
          teacherName: teacher.full_name,
          teacherCode: teacher.teacher_code,
          status: 'skipped',
          message: 'Already requested for this requirement. Not sent again.',
        });
      } else {
        sendable.push(teacher);
      }
    }

    setProgress({ completed: 0, total: sendable.length });

    for (let index = 0; index < sendable.length; index += 1) {
      const teacher = sendable[index];
      if (teacher === undefined) continue;

      try {
        const result = await api.admin.requests.create({
          requirement_id: requirementId,
          teacher_id: teacher.teacher_id,
        });
        batchResults.push({
          teacherId: teacher.teacher_id,
          teacherName: teacher.full_name,
          teacherCode: teacher.teacher_code,
          status: 'sent',
          message: 'Request sent.',
          shortCode: result.short_code,
          expiresAt: result.expires_at,
        });
      } catch (error) {
        const alreadyRequested = error instanceof ApiError && error.code === 'ALREADY_REQUESTED';
        batchResults.push({
          teacherId: teacher.teacher_id,
          teacherName: teacher.full_name,
          teacherCode: teacher.teacher_code,
          status: alreadyRequested ? 'skipped' : 'failed',
          message: bulkSendError(error),
        });
      }

      setProgress({ completed: index + 1, total: sendable.length });
    }

    setResults(batchResults);
    setSelectedTeachers(new Map());
    setStage('results');

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin', 'requests'] }),
      queryClient.invalidateQueries({ queryKey: ['requirements'] }),
    ]);

    const sentCount = batchResults.filter((result) => result.status === 'sent').length;
    const skippedCount = batchResults.filter((result) => result.status === 'skipped').length;
    const failedCount = batchResults.filter((result) => result.status === 'failed').length;

    if (sentCount > 0) {
      const leftovers =
        skippedCount + failedCount > 0
          ? ` ${skippedCount} skipped and ${failedCount} failed.`
          : '';
      snackbar.success(
        'Bulk requests sent',
        `${sentCount} ${pluralRequests(sentCount)} sent.${leftovers}`,
      );
    } else {
      snackbar.warning('No requests sent', 'Review the results for details.');
    }

    setSending(false);
  }

  function handleSubmit(): void {
    if (sending) return;

    if (stage === 'select') {
      if (selectedCount === 0 || !historyReady) return;
      setSendError(null);
      setStage('confirm');
      return;
    }

    if (stage === 'confirm') {
      void handleSend();
      return;
    }

    onClose();
  }

  const selectedRequirementError =
    !lockRequirement && requirementsQuery.isError ? (
      <Alert variant="error" title="Could not load open requirements">
        Refresh the page or try again.
      </Alert>
    ) : null;

  const title =
    stage === 'select'
      ? 'Bulk source teachers'
      : stage === 'confirm'
        ? 'Confirm bulk requests'
        : 'Bulk request results';
  const description =
    stage === 'select'
      ? 'Choose an open requirement, filter approved teachers, and select one or more teachers.'
      : stage === 'confirm'
        ? 'Review the selected teachers before sending.'
        : 'Review what happened for each selected teacher.';
  const resetLabel = stage === 'select' ? 'Reset filters' : stage === 'confirm' ? 'Back' : 'Close';
  const submitLabel =
    stage === 'select'
      ? selectedCount === 0
        ? 'Review selection'
        : `Review ${selectedCount} ${pluralTeachers(selectedCount)}`
      : stage === 'confirm'
        ? sending
          ? `Sending ${progress.completed}/${progress.total}`
          : `Send ${selectedCount} ${pluralRequests(selectedCount)}`
        : 'Done';
  const submitDisabled =
    stage === 'select'
      ? selectedCount === 0 || !historyReady || sending
      : stage === 'confirm'
        ? selectedCount === 0 || !historyReady || sending
        : sending;

  const sentCount = results.filter((result) => result.status === 'sent').length;
  const skippedCount = results.filter((result) => result.status === 'skipped').length;
  const failedCount = results.filter((result) => result.status === 'failed').length;

  return (
    <FilterSheet
      open={open}
      title={title}
      description={description}
      submitLabel={submitLabel}
      resetLabel={resetLabel}
      submitLoading={sending && stage === 'confirm'}
      submitDisabled={submitDisabled}
      size="wide"
      closeLabel="Close bulk source"
      onClose={handleClose}
      onReset={handleReset}
      onSubmit={handleSubmit}
    >
      {stage === 'select' ? (
        <div className="space-y-5">
          {selectedRequirementError}

          <section className="space-y-4 rounded-card border border-line bg-subtle/50 p-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">Requirement</h3>
              <p className="text-sm text-ink-secondary">
                Filters start with the requirement match and can be overridden.
              </p>
            </div>

            <FormField
              id="bulk-source-requirement"
              label="Requirement"
              hint={lockRequirement ? 'Fixed from the requirements list.' : undefined}
            >
              <SearchableSelect
                value={requirementId}
                onChange={handleRequirementChange}
                options={openRequirements.map((requirement) => ({
                  value: requirement.id,
                  label: requirementLabel(requirement),
                }))}
                placeholder={
                  requirementsQuery.isLoading && !lockRequirement
                    ? 'Loading open requirements'
                    : 'Choose an open requirement'
                }
                searchPlaceholder="Search open requirements"
                emptyMessage={
                  requirementsQuery.isLoading
                    ? 'Loading requirements...'
                    : 'No open requirements match your search.'
                }
                disabled={lockRequirement || requirementsQuery.isError || sending}
              />
            </FormField>

            {selectedRequirement === null && requirementId === '' ? (
              <Alert variant="info" title="Choose a requirement">
                Pick an open requirement before choosing teachers.
              </Alert>
            ) : null}

            {selectedRequirement !== null ? (
              <p className="text-sm text-ink-secondary">
                Match: {selectedRequirement.class.name} / {selectedRequirement.subject.name} /{' '}
                {selectedRequirement.district.name}
              </p>
            ) : null}
          </section>

          <section className="space-y-4 rounded-card border border-line bg-surface p-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">Teacher filters</h3>
              <p className="text-sm text-ink-secondary">
                Only approved teachers are shown. Filters apply as you edit.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <FormField id="bulk-source-name" label="Teacher name">
                <Input
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name"
                  disabled={requirementId === '' || sending}
                />
              </FormField>

              <FormField id="bulk-source-mobile" label="Mobile">
                <Input
                  value={mobile}
                  onChange={(event) => {
                    setMobile(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search mobile"
                  inputMode="tel"
                  disabled={requirementId === '' || sending}
                />
              </FormField>

              <FormField id="bulk-source-teacher-state" label="State">
                <SearchableSelect
                  value={stateId}
                  onChange={(value) => {
                    setStateId(value);
                    setDistrictIds([]);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'All states' },
                    ...stateOptions,
                  ]}
                  placeholder={
                    statesLoading && stateOptions.length === 0 ? 'Loading states' : 'Any state'
                  }
                  searchPlaceholder="Search states"
                  emptyMessage="No states match your search."
                  disabled={requirementId === '' || sending}
                />
              </FormField>

              <FormField
                id="bulk-source-teacher-districts"
                label="Districts"
                hint={
                  stateId === ''
                    ? 'Select a state first.'
                    : 'Select one or more districts. Leave all unchecked for all districts in this state.'
                }
              >
                <SearchableMultiSelect
                  values={districtIds}
                  onChange={(values) => {
                    setDistrictIds(values);
                    setPage(1);
                  }}
                  options={districtOptions}
                  placeholder={stateId === '' ? 'Select a state first' : 'All districts'}
                  searchPlaceholder={
                    districtsLoading ? 'Loading districts' : 'Search districts'
                  }
                  emptyMessage={
                    districtsLoading
                      ? 'Loading districts…'
                      : 'No districts match your search.'
                  }
                  disabled={requirementId === '' || sending || stateId === ''}
                />
              </FormField>

              <FormField id="bulk-source-subject" label="Subject">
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
                  disabled={requirementId === '' || sending}
                />
              </FormField>

              <FormField id="bulk-source-class" label="Class">
                <SearchableSelect
                  value={classId}
                  onChange={(value) => {
                    setClassId(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Any class' },
                    ...(classesQuery.data?.items ?? []).map((classItem) => ({
                      value: classItem.id,
                      label: classItem.name,
                    })),
                  ]}
                  placeholder="Any class"
                  searchPlaceholder="Search classes"
                  emptyMessage="No classes match your search."
                  disabled={requirementId === '' || sending}
                />
              </FormField>

              <FormField
                id="bulk-source-experience"
                label="Experience"
                error={
                  experienceLevelsQuery.isError
                    ? 'Could not load experience levels.'
                    : undefined
                }
              >
                <SearchableSelect
                  value={experienceLevelId}
                  onChange={(value) => {
                    setPendingExperienceRequirement(null);
                    setExperienceLevelId(value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Any experience' },
                    ...(experienceLevelsQuery.data?.items ?? []).map((experienceLevel) => ({
                      value: experienceLevel.id,
                      label: experienceLevel.name,
                    })),
                  ]}
                  placeholder={
                    experienceLevelsQuery.isPending
                      ? 'Loading experience levels'
                      : 'Any experience'
                  }
                  searchPlaceholder="Search experience levels"
                  emptyMessage="No experience levels match your search."
                  disabled={requirementId === '' || sending || experienceLevelsQuery.isPending}
                />
              </FormField>

              <FormField
                id="bulk-source-home-pincode"
                label="Home PIN"
                hint={pincodeValid ? 'Optional 6-digit home PIN.' : 'Enter all 6 digits.'}
                error={pincodeValid ? undefined : 'Home PIN must be 6 digits.'}
              >
                <Input
                  value={homePincode}
                  onChange={(event) => {
                    setHomePincode(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setPage(1);
                  }}
                  placeholder="6-digit PIN"
                  inputMode="numeric"
                  maxLength={6}
                  disabled={requirementId === '' || sending}
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={requirementId === '' || sending}
                onClick={resetTeacherFilters}
              >
                Reset to requirement match
              </Button>
            </div>
          </section>

          {requirementId === '' ? null : historyQuery.isError ? (
            <Alert variant="error" title="Could not check existing requests">
              Sending is disabled until previous requests for this requirement are loaded.
            </Alert>
          ) : !historyReady ? (
            <Alert variant="info" title="Checking existing requests">
              Teachers already requested for this requirement will be disabled.
            </Alert>
          ) : (
            <p className="text-sm text-ink-secondary">
              {existingRequestsByTeacher.size} teacher(s) already have a request for this
              requirement. They are disabled and will never be sent again here.
            </p>
          )}

          {requirementId !== '' && !pincodeValid ? (
            <Alert variant="warning" title="Finish the home PIN filter">
              Enter all 6 digits of the home PIN to show teachers.
            </Alert>
          ) : null}

          {requirementId !== '' && canBrowseTeachers ? (
            <>
              {teachersQuery.isError ? (
                <Alert variant="error" title="Could not load teachers">
                  Refresh the page or try again.
                </Alert>
              ) : teachersQuery.isLoading ? (
                <Alert variant="info" title="Loading teachers">
                  Finding approved teachers that match these filters.
                </Alert>
              ) : teachersQuery.isSuccess && teacherItems.length === 0 ? (
                <Alert variant="info" title="No teachers found">
                  Try different teacher filters.
                </Alert>
              ) : (
                <>
                  <div className="flex flex-col gap-3 rounded-card border border-line bg-subtle/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-ink-secondary" role="status">
                      {selectedCount} {pluralTeachers(selectedCount)} selected.
                      {pagination !== undefined
                        ? ` Showing ${teacherItems.length} of ${pagination.total} approved teachers.`
                        : ''}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={selectableOnPage === 0 || selectionDisabled || sending}
                        onClick={selectPage}
                      >
                        Select page ({selectableOnPage})
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11"
                        disabled={selectedCount === 0 || sending}
                        onClick={() => setSelectedTeachers(new Map())}
                      >
                        Clear selection
                      </Button>
                    </div>
                  </div>

                  <div className="hidden overflow-x-auto rounded-card border border-line lg:block">
                    <table className="min-w-full divide-y divide-line text-left text-sm">
                      <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                        <tr>
                          <th className="w-12 px-3 py-3">
                            <span className="sr-only">Select</span>
                          </th>
                          <th className="px-3 py-3">Teacher</th>
                          <th className="px-3 py-3">Contact</th>
                          <th className="px-3 py-3">Matches</th>
                          <th className="px-3 py-3">Districts</th>
                          <th className="px-3 py-3">History</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {teacherItems.map((teacher) => {
                          const existingStatus = existingRequestsByTeacher.get(teacher.teacher_id);
                          const checked = selectedTeachers.has(teacher.teacher_id);
                          const disabled = existingStatus !== undefined || selectionDisabled;

                          return (
                            <tr
                              key={teacher.teacher_id}
                              className={existingStatus !== undefined ? 'bg-subtle/60' : undefined}
                            >
                              <td className="px-3 py-3 align-top">
                                <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                                  <input
                                    type="checkbox"
                                    className="size-5 accent-accent disabled:cursor-not-allowed"
                                    checked={checked}
                                    disabled={disabled}
                                    onChange={() => toggleTeacher(teacher)}
                                    aria-label={`Select ${teacher.full_name}`}
                                  />
                                </label>
                              </td>
                              <td className="px-3 py-3 align-top">
                                <p className="font-semibold text-ink">{teacher.full_name}</p>
                                <p className="text-xs text-ink-muted">{teacher.teacher_code}</p>
                              </td>
                              <td className="px-3 py-3 align-top text-ink-secondary">
                                <p>{contactLine(teacher.contact.email, teacher.contact.mobile)}</p>
                                {teacher.home_pincode !== null ? (
                                  <p className="text-xs text-ink-muted">
                                    Home PIN {teacher.home_pincode}
                                  </p>
                                ) : null}
                              </td>
                              <td className="px-3 py-3 align-top text-ink-secondary">
                                <p>
                                  {teacher.subjects.map((subject) => subject.name).join(', ') ||
                                    'No subjects'}
                                </p>
                                <p className="text-xs text-ink-muted">
                                  Classes:{' '}
                                  {teacher.classes.map((classItem) => classItem.name).join(', ') ||
                                    'None'}
                                </p>
                              </td>
                              <td className="px-3 py-3 align-top text-ink-secondary">
                                {teacher.districts.map((district) => district.name).join(', ') ||
                                  'No districts'}
                              </td>
                              <td className="px-3 py-3 align-top">
                                {existingStatus !== undefined ? (
                                  <>
                                    <span className="inline-flex rounded-full border border-line bg-subtle px-2 py-1 text-xs font-semibold text-ink-secondary">
                                      Already requested
                                    </span>
                                    <p className="mt-1 text-xs text-ink-muted">
                                      {adminStatusLabels[existingStatus]}
                                    </p>
                                  </>
                                ) : (
                                  <span className="text-xs text-ink-muted">Not requested</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid gap-3 lg:hidden">
                    {teacherItems.map((teacher) => {
                      const existingStatus = existingRequestsByTeacher.get(teacher.teacher_id);
                      const checked = selectedTeachers.has(teacher.teacher_id);
                      const disabled = existingStatus !== undefined || selectionDisabled;

                      return (
                        <div
                          key={teacher.teacher_id}
                          className={`flex gap-3 rounded-card border border-line p-4 ${
                            existingStatus !== undefined ? 'bg-subtle/60' : 'bg-surface'
                          }`}
                        >
                          <label className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-start justify-center pt-1">
                            <input
                              type="checkbox"
                              className="size-5 accent-accent disabled:cursor-not-allowed"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleTeacher(teacher)}
                              aria-label={`Select ${teacher.full_name}`}
                            />
                          </label>
                          <div className="min-w-0 flex-1 space-y-2">
                            <div>
                              <p className="font-semibold text-ink">{teacher.full_name}</p>
                              <p className="text-xs text-ink-muted">{teacher.teacher_code}</p>
                            </div>
                            <p className="text-sm text-ink-secondary">
                              {contactLine(teacher.contact.email, teacher.contact.mobile)}
                            </p>
                            <p className="text-sm text-ink-secondary">
                              {teacher.subjects.map((subject) => subject.name).join(', ') ||
                                'No subjects'}{' '}
                              /{' '}
                              {teacher.classes.map((classItem) => classItem.name).join(', ') ||
                                'No classes'}
                            </p>
                            <p className="text-sm text-ink-secondary">
                              {teacher.districts.map((district) => district.name).join(', ') ||
                                'No districts'}
                              {teacher.home_pincode !== null
                                ? ` / Home PIN ${teacher.home_pincode}`
                                : ''}
                            </p>
                            {existingStatus !== undefined ? (
                              <p className="text-xs font-semibold text-ink-secondary">
                                Already requested ({adminStatusLabels[existingStatus]}). Will not
                                be sent again.
                              </p>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {pagination !== undefined && pagination.total_pages > 1 ? (
                    <div className="flex items-center justify-between gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={page <= 1 || sending}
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
                        disabled={page >= pagination.total_pages || sending}
                        onClick={() => setPage((current) => current + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </>
          ) : null}
        </div>
      ) : null}

      {stage === 'confirm' ? (
        <div className="space-y-4">
          {selectedRequirement !== null ? (
            <section className="rounded-card border border-line bg-subtle/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Requirement
              </p>
              <p className="mt-1 font-semibold text-ink">
                {selectedRequirement.title ?? 'Untitled requirement'}
              </p>
              <p className="text-sm text-ink-secondary">
                {requirementLabel(selectedRequirement)}
              </p>
            </section>
          ) : null}

          <Alert variant="info" title={`${selectedCount} ${pluralTeachers(selectedCount)} selected`}>
            Each teacher gets 48 hours to reply. Teachers already requested for this requirement
            are excluded and will never be sent again here.
          </Alert>

          <ul className="divide-y divide-line rounded-card border border-line">
            {Array.from(selectedTeachers.values()).map((teacher) => (
              <li key={teacher.teacher_id} className="p-3">
                <p className="font-semibold text-ink">
                  {teacher.full_name}{' '}
                  <span className="text-xs font-normal text-ink-muted">
                    ({teacher.teacher_code})
                  </span>
                </p>
                <p className="text-sm text-ink-secondary">
                  {contactLine(teacher.contact.email, teacher.contact.mobile)}
                </p>
              </li>
            ))}
          </ul>

          {sending ? (
            <Alert variant="info" title="Sending requests">
              {progress.completed} of {progress.total} finished. Keep this window open.
            </Alert>
          ) : null}

          {sendError !== null ? (
            <Alert variant="error" title="Could not send bulk requests">
              {sendError}
            </Alert>
          ) : null}

          <p className="text-sm leading-6 text-ink-secondary">
            If one teacher cannot be requested, the error is recorded for that teacher and the
            remaining teachers still continue.
          </p>
        </div>
      ) : null}

      {stage === 'results' ? (
        <div className="space-y-4">
          <Alert
            variant={failedCount > 0 || skippedCount > 0 ? 'warning' : 'success'}
            title={`Sent: ${sentCount} / Skipped: ${skippedCount} / Failed: ${failedCount}`}
          >
            {sentCount} {pluralRequests(sentCount)} sent.
            {skippedCount > 0
              ? ` ${skippedCount} skipped so the same teacher is not requested twice.`
              : ''}
            {failedCount > 0 ? ` ${failedCount} failed.` : ''}
          </Alert>

          <ul className="divide-y divide-line rounded-card border border-line">
            {results.map((result) => {
              const deadline =
                result.expiresAt === undefined
                  ? null
                  : (formatIstDateTime(result.expiresAt) ?? result.expiresAt);

              return (
                <li key={result.teacherId} className="space-y-1 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-ink">
                      {result.teacherName}{' '}
                      <span className="text-xs font-normal text-ink-muted">
                        ({result.teacherCode})
                      </span>
                    </p>
                    <span
                      className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${
                        result.status === 'sent'
                          ? 'bg-success-soft text-success'
                          : result.status === 'skipped'
                            ? 'bg-warning-soft text-warning'
                            : 'bg-danger-soft text-danger'
                      }`}
                    >
                      {result.status === 'sent'
                        ? 'Sent'
                        : result.status === 'skipped'
                          ? 'Skipped'
                          : 'Failed'}
                    </span>
                  </div>
                  <p className="text-sm text-ink-secondary">
                    {result.status === 'sent'
                      ? `Code ${result.shortCode ?? ''}${deadline === null ? '' : ` - reply by ${deadline} IST`}`
                      : result.message}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </FilterSheet>
  );
}
