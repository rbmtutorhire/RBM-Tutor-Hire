'use client';

import type { RequestCreateRequest, RequestCreateResponse, RequirementSummary, TeacherSummary } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { FormField } from '@/components/ui/form-field';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { fetchRequirementHistory, requirementHistoryKey } from '@/lib/request-history';
import { formatSalaryRange } from '@/lib/requests';

interface SendRequestSheetProps {
  open: boolean;
  initialRequirementId?: string;
  requirements: RequirementSummary[];
  teachers: TeacherSummary[];
  optionsLoading: boolean;
  optionsError: boolean;
  onClose: () => void;
  onSent: (
    result: RequestCreateResponse,
    context: { requirementTitle: string; teacherName: string; teacherCode: string },
  ) => void;
}

interface FormErrors {
  requirement_id?: string;
  teacher_id?: string;
}

interface SendError {
  title: string;
  description: string;
}

function sendErrorFrom(error: unknown): SendError {
  if (!(error instanceof ApiError)) {
    return { title: 'Could not send request', description: 'Try again in a moment.' };
  }

  switch (error.code) {
    case 'SCHOOL_NOT_VERIFIED':
      return {
        title: 'School is not verified',
        description: 'Approve the school before sending a teacher request.',
      };
    case 'TEACHER_NOT_APPROVED':
      return {
        title: 'Teacher is not approved',
        description: 'Only approved teachers can receive a request.',
      };
    case 'TEACHER_DELETED':
      return {
        title: 'Teacher is unavailable',
        description: 'This teacher account was deleted. Choose another teacher.',
      };
    case 'AGREEMENT_REQUIRED':
      return {
        title: 'Teacher agreement is missing',
        description: 'The teacher must accept the current agreement before receiving requests.',
      };
    case 'REQUIREMENT_CLOSED':
      return {
        title: 'Requirement is not open',
        description: 'Reopen the requirement before sending another request.',
      };
    case 'ALREADY_REQUESTED':
      return {
        title: 'Teacher already requested',
        description:
          'This teacher already has a request for this requirement. They are not sent again.',
      };
    case 'NOT_FOUND':
      return {
        title: 'Teacher or requirement not found',
        description: 'The option may have changed. Refresh the options and try again.',
      };
    case 'VALIDATION_ERROR':
      return {
        title: 'Check the form',
        description: error.message,
      };
    default:
      return { title: 'Could not send request', description: error.message };
  }
}

export function SendRequestSheet({
  open,
  initialRequirementId = '',
  requirements,
  teachers,
  optionsLoading,
  optionsError,
  onClose,
  onSent,
}: SendRequestSheetProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [requirementId, setRequirementId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [sendError, setSendError] = useState<SendError | null>(null);

  const openRequirements = requirements.filter((requirement) => requirement.status === 'open');
  const initialOpenRequirementId = openRequirements.some(
    (requirement) => requirement.id === initialRequirementId,
  )
    ? initialRequirementId
    : '';
  const approvedTeachers = teachers;

  const historyQuery = useQuery({
    queryKey: requirementHistoryKey(requirementId),
    queryFn: () => fetchRequirementHistory(requirementId),
    enabled: open && requirementId !== '',
  });
  const historyReady = historyQuery.isSuccess && !historyQuery.isFetching;
  const waitingForHistory = requirementId !== '' && !historyReady;
  const existingTeacherIds = useMemo(
    () => new Set((historyQuery.data ?? []).map((request) => request.teacher.id)),
    [historyQuery.data],
  );
  const eligibleTeachers = approvedTeachers.filter(
    (teacher) => !existingTeacherIds.has(teacher.teacher_id),
  );

  const sendMutation = useMutation({
    mutationFn: async (variables: { requirementId: string; teacherId: string }) => {
      let history: Awaited<ReturnType<typeof fetchRequirementHistory>>;

      try {
        history = await fetchRequirementHistory(variables.requirementId);
      } catch {
        throw new ApiError(
          'NETWORK_ERROR',
          0,
          'Could not verify previous requests. Try again before sending.',
        );
      }

      queryClient.setQueryData(requirementHistoryKey(variables.requirementId), history);

      if (history.some((request) => request.teacher.id === variables.teacherId)) {
        throw new ApiError(
          'ALREADY_REQUESTED',
          409,
          'This teacher already has a request for this requirement.',
        );
      }

      const body: RequestCreateRequest = {
        requirement_id: variables.requirementId,
        teacher_id: variables.teacherId,
      };
      return api.admin.requests.create(body);
    },
    onSuccess: (result, variables) => {
      const requirement = requirements.find((item) => item.id === variables.requirementId);
      const teacher = teachers.find((item) => item.teacher_id === variables.teacherId);
      onSent(result, {
        requirementTitle: requirement?.title ?? 'Untitled requirement',
        teacherName: teacher?.full_name ?? 'Teacher',
        teacherCode: teacher?.teacher_code ?? '',
      });
    },
    onError: (error) => {
      const serverFields = fieldErrors(error);
      const nextErrors: FormErrors = {};
      if (serverFields.requirement_id !== undefined) {
        nextErrors.requirement_id = serverFields.requirement_id;
      }
      if (serverFields.teacher_id !== undefined) {
        nextErrors.teacher_id = serverFields.teacher_id;
      }
      setErrors(nextErrors);
      setSendError(sendErrorFrom(error));
    },
  });

  const { reset: resetMutation } = sendMutation;

  useEffect(() => {
    if (!open) return;
    setRequirementId(initialOpenRequirementId);
    setTeacherId('');
    setErrors({});
    setSendError(null);
    resetMutation();
  }, [open, initialOpenRequirementId, resetMutation]);

  useEffect(() => {
    if (!historyReady || teacherId === '' || !existingTeacherIds.has(teacherId)) return;

    setTeacherId('');
    setErrors((current) => ({
      ...current,
      teacher_id: 'This teacher has already been requested for this requirement.',
    }));
  }, [existingTeacherIds, historyReady, teacherId]);

  useEffect(() => {
    if (Object.keys(errors).length > 0 || sendError !== null) {
      revealFirstError(contentRef.current);
    }
  }, [errors, sendError]);

  function clearFailure(): void {
    setSendError(null);
    if (sendMutation.isError) {
      resetMutation();
    }
  }

  function clearFieldError(field: keyof FormErrors): void {
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleClose(): void {
    if (sendMutation.isPending) return;
    onClose();
  }

  function handleReset(): void {
    if (sendMutation.isPending) return;
    setRequirementId('');
    setTeacherId('');
    setErrors({});
    setSendError(null);
    resetMutation();
  }

  function handleSubmit(): void {
    if (sendMutation.isPending) return;

    const nextErrors: FormErrors = {};
    if (requirementId === '') {
      nextErrors.requirement_id = 'Choose a requirement.';
    }
    if (teacherId === '') {
      nextErrors.teacher_id = 'Choose a teacher.';
    } else if (requirementId !== '' && !historyReady) {
      nextErrors.teacher_id = historyQuery.isError
        ? 'Could not check previous requests. Try again.'
        : 'Checking previous requests. Wait a moment.';
    } else if (existingTeacherIds.has(teacherId)) {
      nextErrors.teacher_id = 'This teacher has already been requested for this requirement.';
    }

    setSendError(null);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    sendMutation.mutate({ requirementId, teacherId });
  }

  const noOpenRequirements = !optionsLoading && !optionsError && openRequirements.length === 0;
  const noApprovedTeachers = !optionsLoading && !optionsError && approvedTeachers.length === 0;
  const noEligibleTeachers =
    !optionsLoading &&
    !optionsError &&
    !waitingForHistory &&
    requirementId !== '' &&
    approvedTeachers.length > 0 &&
    eligibleTeachers.length === 0;

  return (
    <FilterSheet
      open={open}
      title="Send request"
      description="Send a requirement to an approved teacher. The teacher has 48 hours to reply."
      submitLabel="Send request"
      resetLabel="Clear"
      submitLoading={sendMutation.isPending}
      submitDisabled={
        optionsLoading ||
        optionsError ||
        noOpenRequirements ||
        noApprovedTeachers ||
        waitingForHistory
      }
      onClose={handleClose}
      onReset={handleReset}
      onSubmit={handleSubmit}
    >
      <div ref={contentRef} className="space-y-4">
        {optionsError ? (
          <Alert variant="error" title="Could not load options">
            Refresh the page and try again.
          </Alert>
        ) : null}

        {optionsLoading ? (
          <Alert variant="info" title="Loading requirements and teachers">
            This should only take a moment.
          </Alert>
        ) : null}

        {noOpenRequirements ? (
          <Alert variant="warning" title="No open requirements">
            Open a requirement before sending a teacher request.
          </Alert>
        ) : null}

        {noApprovedTeachers ? (
          <Alert variant="warning" title="No approved teachers">
            Approve a teacher before sending a request.
          </Alert>
        ) : null}

        {noEligibleTeachers ? (
          <Alert variant="warning" title="No available teachers">
            Every approved teacher in the loaded list already has a request for this requirement.
          </Alert>
        ) : null}

        {requirementId !== '' && historyQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not check previous requests">
              Sending is disabled until previous requests for this requirement are loaded.
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              loading={historyQuery.isFetching}
              onClick={() => void historyQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {requirementId !== '' && waitingForHistory && !historyQuery.isError ? (
          <Alert variant="info" title="Checking previous requests">
            Teachers already requested for this requirement will be hidden.
          </Alert>
        ) : null}

        {sendError !== null ? (
          <Alert variant="error" title={sendError.title}>
            {sendError.description}
          </Alert>
        ) : null}

        <FormField id="send-request-requirement" label="Requirement" error={errors.requirement_id}>
          <SearchableSelect
            value={requirementId}
            onChange={(value) => {
              setRequirementId(value);
              setTeacherId('');
              setErrors({});
              clearFailure();
            }}
            options={openRequirements.map((requirement) => ({
              value: requirement.id,
              label: `${requirement.title ?? 'Untitled requirement'} · ${requirement.class.name} · ${requirement.subject.name} · ${formatSalaryRange(requirement.salary_min, requirement.salary_max)}`,
            }))}
            placeholder="Choose an open requirement"
            searchPlaceholder="Search requirements"
            emptyMessage="No open requirements match your search."
            disabled={optionsLoading || optionsError || sendMutation.isPending}
            aria-invalid={errors.requirement_id === undefined ? undefined : true}
          />
        </FormField>

        <FormField
          id="send-request-teacher"
          label="Teacher"
          error={errors.teacher_id}
          hint={
            requirementId !== '' && historyReady && existingTeacherIds.size > 0
              ? `${existingTeacherIds.size} teacher(s) with an existing request for this requirement are hidden.`
              : undefined
          }
        >
          <SearchableSelect
            value={teacherId}
            onChange={(value) => {
              setTeacherId(value);
              clearFieldError('teacher_id');
              clearFailure();
            }}
            options={eligibleTeachers.map((teacher) => ({
              value: teacher.teacher_id,
              label: `${teacher.full_name} (${teacher.teacher_code})`,
            }))}
            placeholder={
              requirementId === ''
                ? 'Choose a requirement first'
                : waitingForHistory
                  ? historyQuery.isError
                    ? 'Could not check previous requests'
                    : 'Checking previous requests'
                  : eligibleTeachers.length === 0
                    ? 'No available teachers'
                    : 'Choose an approved teacher'
            }
            searchPlaceholder="Search teachers"
            emptyMessage={
              requirementId === ''
                ? 'Choose a requirement first.'
                : waitingForHistory
                  ? 'Checking previous requests...'
                  : 'No available approved teachers match your search.'
            }
            disabled={
              optionsLoading ||
              optionsError ||
              sendMutation.isPending ||
              requirementId === '' ||
              !historyReady
            }
            aria-invalid={errors.teacher_id === undefined ? undefined : true}
          />
        </FormField>

        <p className="text-sm leading-6 text-ink-secondary">
          The teacher sees the requirement, salary range and district, plus a short code. The school
          name stays hidden until the teacher joins.
        </p>
      </div>
    </FilterSheet>
  );
}
