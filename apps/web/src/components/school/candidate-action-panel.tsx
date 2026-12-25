'use client';

import type { PipelineCard, PipelineCardListResponse, SchoolCandidateDetail } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Handshake,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useState } from 'react';

import {
  FinalSelectDialog,
  InterviewResultDialog,
  MarkJoinedDialog,
  NoShowDialog,
  RejectCandidateDialog,
  ScheduleInterviewDialog,
  type InterviewResultValues,
  type MarkJoinedValues,
  type RejectCandidateValues,
  type ScheduleInterviewValues,
} from '@/components/school/school-pipeline-dialogs';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError, fieldErrors } from '@/lib/api-client';
import { schoolCandidateQueryKey, schoolPipelineQueryKey } from '@/lib/school-pipeline';

type DialogKind = 'reject' | 'schedule' | 'complete' | 'no-show' | 'final-select' | 'mark-joined';

type CandidateAction =
  | { kind: 'select' }
  | { kind: 'reject'; reason: string }
  | {
      kind: 'schedule-interview';
      scheduledAt: string;
      mode: 'online' | 'offline';
      notes?: string;
    }
  | { kind: 'interview-complete'; result: 'selected' | 'rejected'; feedback?: string }
  | { kind: 'interview-no-show' }
  | { kind: 'final-select' }
  | { kind: 'mark-joined'; joinedOn: string; salaryConfirmed: true; salaryAmount: number };

function actionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'SCHOOL_BLOCKED':
        return 'Your school account is blocked. You can read the pipeline, but actions are disabled.';
      case 'INVALID_STAGE_TRANSITION':
        return 'This candidate has already moved to another stage. Refresh the page to see the latest status.';
      case 'NOT_FOUND':
        return 'This candidate is no longer available in your pipeline.';
      case 'AGREEMENT_REQUIRED':
        return "This teacher's agreement is not current, so the candidate cannot be marked joined yet. Contact the admin team.";
      case 'COMMISSION_RANGE':
        return "The admin team needs to review this teacher's joining setup before the candidate can be marked joined.";
      case 'VALIDATION_ERROR':
        return 'Please correct the highlighted fields and try again.';
      default:
        return error.message;
    }
  }

  return error instanceof Error ? error.message : 'Try again.';
}

function stageGuidance(card: PipelineCard): string {
  if (card.status === 'rejected') {
    return card.interview.status === 'no_show'
      ? 'This candidate was marked as a no-show and is rejected. This stage is read-only.'
      : 'This candidate was rejected for this requirement. This stage is read-only.';
  }

  switch (card.status) {
    case 'sent_to_school':
      return 'Review the placement profile and select the candidate to schedule an interview, or reject them.';
    case 'selected':
      return 'The candidate is selected. Schedule an interview for a date and time that works for your school.';
    case 'interview_scheduled':
      return 'Record the interview result after the interview. If the candidate does not attend, report a no-show.';
    case 'interview_completed':
      return 'The interview is complete. Final select the candidate if you want to move forward, or reject them.';
    case 'final_selected':
      return 'The candidate is final selected. Mark them joined once they join and the salary is confirmed.';
    case 'joined':
      return 'This candidate has joined. Contact the admin team if the candidate leaves or a correction is needed.';
    default:
      return '';
  }
}

function successMessage(action: CandidateAction): { title: string; description: string } {
  switch (action.kind) {
    case 'select':
      return {
        title: 'Candidate selected',
        description: 'The teacher has been notified that you selected them.',
      };
    case 'reject':
      return {
        title: 'Candidate rejected',
        description: 'The candidate is now in the Rejected tab.',
      };
    case 'schedule-interview':
      return {
        title: 'Interview scheduled',
        description: 'The teacher has been notified of the interview.',
      };
    case 'interview-complete':
      return action.result === 'selected'
        ? {
            title: 'Interview result recorded',
            description: 'The candidate moved to interview completed.',
          }
        : {
            title: 'Interview result recorded',
            description: 'The candidate was rejected for this requirement.',
          };
    case 'interview-no-show':
      return {
        title: 'No-show recorded',
        description: 'The candidate was rejected and the interview was marked as a no-show.',
      };
    case 'final-select':
      return {
        title: 'Candidate final selected',
        description: 'Mark the candidate joined once they join.',
      };
    case 'mark-joined':
      return {
        title: 'Candidate marked joined',
        description: 'This hiring stage is complete.',
      };
  }
}

export function CandidateActionPanel({
  requirementId,
  card,
  blocked,
}: {
  requirementId: string;
  card: PipelineCard;
  blocked: boolean;
}) {
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const [dialog, setDialog] = useState<DialogKind | null>(null);

  const actionMutation = useMutation<PipelineCard | null, Error, CandidateAction>({
    mutationFn: async (action) => {
      switch (action.kind) {
        case 'select':
          return api.school.pipeline.select(card.id);
        case 'reject':
          return api.school.pipeline.reject(card.id, { reason: action.reason });
        case 'schedule-interview':
          return api.school.pipeline.scheduleInterview(card.id, {
            scheduled_at: action.scheduledAt,
            mode: action.mode,
            ...(action.notes === undefined ? {} : { notes: action.notes }),
          });
        case 'interview-complete':
          return api.school.pipeline.completeInterview(card.id, {
            result: action.result,
            ...(action.feedback === undefined ? {} : { feedback: action.feedback }),
          });
        case 'interview-no-show':
          await api.school.pipeline.reportNoShow(card.id);
          return null;
        case 'final-select':
          return api.school.pipeline.finalSelect(card.id);
        case 'mark-joined':
          return api.school.pipeline.markJoined(card.id, {
            joined_on: action.joinedOn,
            salary_confirmed: action.salaryConfirmed,
            salary_amount: action.salaryAmount,
          });
      }
    },
    onSuccess: async (updated, action) => {
      if (updated !== null) {
        queryClient.setQueryData<PipelineCardListResponse>(
          schoolPipelineQueryKey(requirementId),
          (current) =>
            current === undefined
              ? current
              : {
                  ...current,
                  items: current.items.map((item) => (item.id === updated.id ? updated : item)),
                },
        );
        queryClient.setQueryData<SchoolCandidateDetail>(
          schoolCandidateQueryKey(card.id),
          (current) =>
            current === undefined
              ? current
              : {
                  ...current,
                  stage_history: updated.stage_history,
                  interview:
                    updated.interview.date !== null && updated.interview.time !== null
                      ? updated.interview
                      : null,
                  interview_notes: updated.interview_notes,
                  interview_feedback: updated.interview_feedback,
                  messages: updated.messages,
                },
        );
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: schoolPipelineQueryKey(requirementId) }),
        queryClient.invalidateQueries({ queryKey: schoolCandidateQueryKey(card.id) }),
      ]);

      setDialog(null);
      const message = successMessage(action);
      snackbar.success(message.title, message.description);
    },
  });

  const actionError = actionMutation.isError ? actionErrorMessage(actionMutation.error) : null;
  const serverFieldErrors = actionMutation.isError ? fieldErrors(actionMutation.error) : {};

  function clearActionError(): void {
    if (!actionMutation.isPending && actionMutation.isError) {
      actionMutation.reset();
    }
  }

  function openDialog(kind: DialogKind): void {
    if (blocked || actionMutation.isPending) return;
    actionMutation.reset();
    setDialog(kind);
  }

  function closeDialog(): void {
    if (actionMutation.isPending) return;
    setDialog(null);
    actionMutation.reset();
  }

  function selectCandidate(): void {
    if (blocked || actionMutation.isPending) return;
    actionMutation.reset();
    actionMutation.mutate({ kind: 'select' });
  }

  const pending = actionMutation.isPending;
  const canSelect = card.status === 'sent_to_school';
  const canReject =
    card.status === 'sent_to_school' ||
    card.status === 'selected' ||
    card.status === 'interview_scheduled' ||
    card.status === 'interview_completed' ||
    card.status === 'final_selected';
  const canSchedule = card.status === 'selected';
  const canComplete = card.status === 'interview_scheduled';
  const canReportNoShow = card.status === 'interview_scheduled';
  const canFinalSelect = card.status === 'interview_completed';
  const canMarkJoined = card.status === 'final_selected';
  const readOnly = card.status === 'joined' || card.status === 'rejected';
  const selectLoading = pending && actionMutation.variables?.kind === 'select';

  return (
    <>
      <Card>
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
            Candidate actions
          </p>
          <h2 className="text-lg font-semibold text-ink">Next step</h2>
          <p className="text-sm leading-6 text-ink-secondary">{stageGuidance(card)}</p>
        </CardHeader>
        <CardContent className="space-y-3">
          {blocked ? (
            <Alert variant="warning" title="Pipeline actions are disabled">
              Your school account is blocked. You can read this candidate and pipeline, but actions
              cannot be taken until the account is unblocked.
            </Alert>
          ) : null}

          {actionError !== null && dialog === null ? (
            <Alert variant="error" title="Could not select the candidate">
              {actionError}
            </Alert>
          ) : null}

          {canSelect ? (
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={blocked || pending}
              loading={selectLoading}
              leadingIcon={<UserCheck aria-hidden="true" className="size-4" />}
              onClick={selectCandidate}
            >
              Select candidate
            </Button>
          ) : null}

          {canSchedule ? (
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={blocked || pending}
              leadingIcon={<CalendarClock aria-hidden="true" className="size-4" />}
              onClick={() => openDialog('schedule')}
            >
              Schedule interview
            </Button>
          ) : null}

          {canComplete ? (
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={blocked || pending}
              leadingIcon={<ClipboardCheck aria-hidden="true" className="size-4" />}
              onClick={() => openDialog('complete')}
            >
              Record interview result
            </Button>
          ) : null}

          {canFinalSelect ? (
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={blocked || pending}
              leadingIcon={<CheckCircle2 aria-hidden="true" className="size-4" />}
              onClick={() => openDialog('final-select')}
            >
              Final select
            </Button>
          ) : null}

          {canMarkJoined ? (
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={blocked || pending}
              leadingIcon={<Handshake aria-hidden="true" className="size-4" />}
              onClick={() => openDialog('mark-joined')}
            >
              Mark joined
            </Button>
          ) : null}

          {canReportNoShow ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full border-danger/40 text-danger hover:bg-danger-soft"
              disabled={blocked || pending}
              onClick={() => openDialog('no-show')}
            >
              Report no-show
            </Button>
          ) : null}

          {canReject ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full border-danger/40 text-danger hover:bg-danger-soft"
              disabled={blocked || pending}
              leadingIcon={<UserX aria-hidden="true" className="size-4" />}
              onClick={() => openDialog('reject')}
            >
              Reject candidate
            </Button>
          ) : null}

          {readOnly ? (
            <p className="rounded-control border border-line bg-subtle/70 p-3 text-sm leading-6 text-ink-secondary">
              {card.status === 'joined'
                ? 'Contact the admin team for any post-joining changes.'
                : 'Rejected candidates have no further school actions in this pipeline.'}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {dialog === 'reject' ? (
        <RejectCandidateDialog
          candidateName={card.teacher.full_name}
          loading={pending}
          error={actionError}
          fieldErrors={serverFieldErrors}
          onClearError={clearActionError}
          onClose={closeDialog}
          onConfirm={(values: RejectCandidateValues) =>
            actionMutation.mutate({ kind: 'reject', reason: values.reason })
          }
        />
      ) : null}

      {dialog === 'schedule' ? (
        <ScheduleInterviewDialog
          candidateName={card.teacher.full_name}
          loading={pending}
          error={actionError}
          fieldErrors={serverFieldErrors}
          onClearError={clearActionError}
          onClose={closeDialog}
          onConfirm={(values: ScheduleInterviewValues) =>
            actionMutation.mutate({
              kind: 'schedule-interview',
              scheduledAt: values.scheduledAt,
              mode: values.mode,
              notes: values.notes,
            })
          }
        />
      ) : null}

      {dialog === 'complete' ? (
        <InterviewResultDialog
          candidateName={card.teacher.full_name}
          loading={pending}
          error={actionError}
          fieldErrors={serverFieldErrors}
          onClearError={clearActionError}
          onClose={closeDialog}
          onConfirm={(values: InterviewResultValues) =>
            actionMutation.mutate({
              kind: 'interview-complete',
              result: values.result,
              feedback: values.feedback,
            })
          }
        />
      ) : null}

      {dialog === 'no-show' ? (
        <NoShowDialog
          candidateName={card.teacher.full_name}
          loading={pending}
          error={actionError}
          onClose={closeDialog}
          onConfirm={() => actionMutation.mutate({ kind: 'interview-no-show' })}
        />
      ) : null}

      {dialog === 'final-select' ? (
        <FinalSelectDialog
          candidateName={card.teacher.full_name}
          loading={pending}
          error={actionError}
          onClose={closeDialog}
          onConfirm={() => actionMutation.mutate({ kind: 'final-select' })}
        />
      ) : null}

      {dialog === 'mark-joined' ? (
        <MarkJoinedDialog
          candidateName={card.teacher.full_name}
          loading={pending}
          error={actionError}
          fieldErrors={serverFieldErrors}
          onClearError={clearActionError}
          onClose={closeDialog}
          onConfirm={(values: MarkJoinedValues) =>
            actionMutation.mutate({
              kind: 'mark-joined',
              joinedOn: values.joinedOn,
              salaryConfirmed: values.salaryConfirmed,
              salaryAmount: values.salaryAmount,
            })
          }
        />
      ) : null}
    </>
  );
}
