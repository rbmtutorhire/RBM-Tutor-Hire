'use client';

import type { Message, SchoolCandidateDetail } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarClock, History, MessageSquare, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { MessageComposer } from '@/components/messages/message-composer';
import { MessageItem } from '@/components/messages/message-item';
import { CandidateActionPanel } from '@/components/school/candidate-action-panel';
import { CandidateAvatar } from '@/components/school/candidate-avatar';
import { SchoolCandidateStatusBadge } from '@/components/school/school-candidate-status-badge';
import { SchoolStatusCard } from '@/components/school/school-status-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { api, ApiError } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';
import { messageActionErrorMessage } from '@/lib/messages';
import {
  formatClockTime,
  formatIstDate,
  interviewModeLabel,
  interviewStatusLabel,
} from '@/lib/requests';
import {
  formatExpectedSalary,
  formatExperienceMonths,
  formatReferenceList,
  pipelineMessageSenderLabel,
  schoolCandidateQueryKey,
  schoolPipelineQueryKey,
  stageHistoryLabel,
  stageHistoryWhen,
  toPipelineCardStatus,
} from '@/lib/school-pipeline';
import { cn } from '@/lib/utils';

const interviewStatusStyles = {
  scheduled: 'bg-warning-soft text-warning',
  completed: 'bg-info-soft text-info',
  no_show: 'bg-danger-soft text-danger',
} as const;

function withPipelineMessageSeen(
  detail: SchoolCandidateDetail | undefined,
  message: Message,
): SchoolCandidateDetail | undefined {
  if (detail === undefined) {
    return detail;
  }

  return {
    ...detail,
    messages: detail.messages.map((item) =>
      item.id === message.id ? { ...item, seen_at: message.seen_at } : item,
    ),
  };
}

function withSchoolPipelineMessage(
  detail: SchoolCandidateDetail | undefined,
  message: Message,
): SchoolCandidateDetail | undefined {
  if (detail === undefined || detail.messages.some((item) => item.id === message.id)) {
    return detail;
  }

  return {
    ...detail,
    messages: [
      ...detail.messages,
      {
        id: message.id,
        sent_by_role: 'school',
        message_body: message.message_body,
        sent_at: message.sent_at,
        seen_at: message.seen_at,
      },
    ],
  };
}

function CandidateDetailContent() {
  const params = useParams<{ id: string; candidateId: string }>();
  const queryClient = useQueryClient();
  const { stateNameById } = useLocationNames();
  const [messageError, setMessageError] = useState<string | null>(null);
  const [messageStatus, setMessageStatus] = useState<string | null>(null);

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const requirementQuery = useQuery({
    queryKey: ['requirements', params.id],
    queryFn: () => api.requirements.get(params.id),
  });
  const pipelineQuery = useQuery({
    queryKey: schoolPipelineQueryKey(params.id),
    queryFn: () => api.school.pipeline.list(params.id),
  });
  const candidateKey = schoolCandidateQueryKey(params.candidateId);
  const candidateQuery = useQuery({
    queryKey: candidateKey,
    queryFn: () => api.school.pipeline.get(params.candidateId),
    retry: false,
  });

  const markSeenMutation = useMutation({
    mutationFn: (messageId: string) => api.messages.markSeen(messageId),
    onSuccess: (updated) => {
      setMessageError(null);
      setMessageStatus('Message marked as seen.');
      queryClient.setQueryData<SchoolCandidateDetail>(candidateKey, (current) =>
        withPipelineMessageSeen(current, updated),
      );
    },
    onError: async (error) => {
      setMessageStatus(null);

      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        setMessageError('This message is no longer available. The thread has been refreshed.');
        await candidateQuery.refetch();
        return;
      }

      if (error instanceof ApiError && error.code === 'SCHOOL_BLOCKED') {
        setMessageError(messageActionErrorMessage(error, 'Could not mark the message as seen.'));
        await Promise.all([meQuery.refetch(), candidateQuery.refetch()]);
        return;
      }

      setMessageError(
        messageActionErrorMessage(error, 'Could not mark the message as seen. Try again.'),
      );
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: (message: string) =>
      api.school.requirements.messages.create(params.id, {
        requirement_teacher_id: params.candidateId,
        to_role: 'teacher',
        message,
      }),
    onSuccess: (created) => {
      setMessageError(null);
      setMessageStatus('Message sent.');
      queryClient.setQueryData<SchoolCandidateDetail>(candidateKey, (current) =>
        withSchoolPipelineMessage(current, created),
      );
    },
    onError: async (error) => {
      setMessageStatus(null);

      if (error instanceof ApiError && error.code === 'SCHOOL_BLOCKED') {
        await Promise.all([meQuery.refetch(), candidateQuery.refetch()]);
        return;
      }

      if (error instanceof ApiError && error.code === 'CANDIDATE_NOT_FOUND') {
        await Promise.all([candidateQuery.refetch(), pipelineQuery.refetch()]);
        return;
      }

      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        await Promise.all([requirementQuery.refetch(), candidateQuery.refetch()]);
      }
    },
  });

  if (
    meQuery.isLoading ||
    requirementQuery.isLoading ||
    pipelineQuery.isLoading ||
    candidateQuery.isLoading
  ) {
    return <PageLoader label="Loading candidate" />;
  }

  if (requirementQuery.isError) {
    return (
      <Alert variant="error" title="Could not load the requirement">
        It may have been removed, or you may not have access. Return to{' '}
        <Link className="underline" href="/school/requirements">
          your requirements
        </Link>
        .
      </Alert>
    );
  }

  if (pipelineQuery.isError) {
    return (
      <Alert variant="error" title="Could not load the pipeline">
        <p>Refresh the page and try again.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => void pipelineQuery.refetch()}
          >
            Try again
          </Button>
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            href={`/school/requirements/${params.id}`}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to pipeline
          </Link>
        </div>
      </Alert>
    );
  }

  if (candidateQuery.isError) {
    const notFound =
      candidateQuery.error instanceof ApiError && candidateQuery.error.status === 404;

    return (
      <Alert
        variant="error"
        title={notFound ? 'Candidate not found' : 'Could not load the candidate'}
      >
        <p>
          {notFound
            ? 'This candidate is not available in this requirement pipeline. They may be outside the shared stages for your school.'
            : 'Refresh the page and try again.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {notFound ? null : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => void candidateQuery.refetch()}
            >
              Try again
            </Button>
          )}
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            href={`/school/requirements/${params.id}`}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to pipeline
          </Link>
        </div>
      </Alert>
    );
  }

  const school = meQuery.data?.school;
  const requirement = requirementQuery.data;
  const detail = candidateQuery.data;
  const card = pipelineQuery.data?.items.find((item) => item.id === params.candidateId);

  if (school === undefined || requirement === undefined) {
    return (
      <Alert variant="error" title="School profile missing">
        Contact the admin team before opening a candidate.
      </Alert>
    );
  }

  if (detail === undefined || card === undefined) {
    return (
      <Alert variant="error" title="Candidate not found">
        <p>This candidate is not available in this requirement pipeline.</p>
        <Link
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          href={`/school/requirements/${params.id}`}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to pipeline
        </Link>
      </Alert>
    );
  }

  const teacher = detail.candidate;
  const blocked = school.is_active === false;

  return (
    <div className="space-y-7">
      <header className="space-y-3">
        <Link
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          href={`/school/requirements/${requirement.id}`}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to pipeline
        </Link>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          Candidate review
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-primary">
            {teacher.full_name}
          </h1>
          <SchoolCandidateStatusBadge
            status={card.status}
            interviewStatus={card.interview.status}
          />
        </div>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          Requirement:{' '}
          <Link
            className="font-semibold text-primary hover:underline"
            href={`/school/requirements/${requirement.id}`}
          >
            {requirement.title ?? 'Untitled requirement'}
          </Link>{' '}
          · {requirement.subject.name} · {requirement.class.name} ·{' '}
          {formatDistrictState(
            requirement.district.name,
            stateNameById.get(requirement.district.state_id),
          )}
        </p>
      </header>

      <SchoolStatusCard school={school} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] lg:items-start">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Card>
            <CardContent className="space-y-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <CandidateAvatar
                  fullName={teacher.full_name}
                  photoUrl={teacher.photo_url}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
                    Placement profile
                  </p>
                  <h2 className="mt-1 break-words text-xl font-semibold text-ink">
                    {teacher.full_name}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                      <ShieldCheck aria-hidden="true" className="size-3.5" />
                      Verified teacher
                    </span>
                    <SchoolCandidateStatusBadge
                      status={card.status}
                      interviewStatus={card.interview.status}
                    />
                  </div>
                </div>
              </div>

              <dl className="grid gap-x-6 gap-y-4 border-t border-line pt-5 text-sm sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Subjects
                  </dt>
                  <dd className="mt-1 break-words text-ink-secondary">
                    {formatReferenceList(teacher.subjects, 'Not added')}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Classes
                  </dt>
                  <dd className="mt-1 break-words text-ink-secondary">
                    {formatReferenceList(teacher.classes, 'Not added')}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Preferred districts
                  </dt>
                  <dd className="mt-1 break-words text-ink-secondary">
                    {formatReferenceList(teacher.districts, 'Not specified')}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Experience
                  </dt>
                  <dd className="mt-1 text-ink-secondary">
                    {formatExperienceMonths(teacher.experience_months)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Expected salary
                  </dt>
                  <dd className="mt-1 break-words text-ink-secondary tabular-nums">
                    {formatExpectedSalary(teacher)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <CandidateActionPanel requirementId={requirement.id} card={card} blocked={blocked} />
        </aside>

        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2">
          <Card>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2">
                <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-primary" />
                <h2 className="text-lg font-semibold text-ink">Interview</h2>
              </div>

              {detail.interview === null ? (
                <p className="text-sm leading-6 text-ink-secondary">
                  No interview has been scheduled yet.
                </p>
              ) : (
                <div className="space-y-4">
                  <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                    <div className="min-w-0">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Date
                      </dt>
                      <dd className="mt-1 text-ink-secondary tabular-nums">
                        {formatIstDate(detail.interview.date) ?? 'Not set'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Time
                      </dt>
                      <dd className="mt-1 text-ink-secondary tabular-nums">
                        {formatClockTime(detail.interview.time) ?? 'Not set'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Mode
                      </dt>
                      <dd className="mt-1 text-ink-secondary">
                        {interviewModeLabel(detail.interview.mode)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Status
                      </dt>
                      <dd className="mt-1">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
                            detail.interview.status === null
                              ? 'bg-subtle text-ink-secondary'
                              : interviewStatusStyles[detail.interview.status],
                          )}
                        >
                          {interviewStatusLabel(detail.interview.status)}
                        </span>
                      </dd>
                    </div>
                  </dl>

                  {detail.interview_notes !== null ? (
                    <div className="space-y-1.5 border-t border-line pt-4">
                      <h3 className="text-sm font-semibold text-ink">Interview notes</h3>
                      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink-secondary">
                        {detail.interview_notes}
                      </p>
                    </div>
                  ) : null}

                  {detail.interview_feedback !== null ? (
                    <div className="space-y-1.5 border-t border-line pt-4">
                      <h3 className="text-sm font-semibold text-ink">Interview feedback</h3>
                      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink-secondary">
                        {detail.interview_feedback}
                      </p>
                    </div>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2">
                <History aria-hidden="true" className="size-5 shrink-0 text-primary" />
                <h2 className="text-lg font-semibold text-ink">Stage history</h2>
              </div>

              {detail.stage_history.length === 0 ? (
                <p className="text-sm leading-6 text-ink-secondary">
                  No stage history is available for this candidate.
                </p>
              ) : (
                <ol className="space-y-3">
                  {detail.stage_history.map((entry, index) => {
                    const isLatest = index === detail.stage_history.length - 1;
                    return (
                      <li key={`${entry.status}-${index}`} className="flex items-start gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-2 size-2.5 shrink-0 rounded-full',
                            isLatest ? 'bg-accent' : 'bg-line-strong',
                          )}
                        />
                        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                          <SchoolCandidateStatusBadge
                            label={stageHistoryLabel(entry.status)}
                            status={toPipelineCardStatus(entry.status)}
                            interviewStatus={card.interview.status}
                          />
                          <span className="text-xs text-ink-muted tabular-nums">
                            {stageHistoryWhen(entry)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2">
                <MessageSquare aria-hidden="true" className="size-5 shrink-0 text-primary" />
                <h2 className="text-lg font-semibold text-ink">Messages</h2>
              </div>
              <p className="text-sm leading-6 text-ink-secondary">
                Messages about this candidate with the teacher and admin team. The admin team
                coordinates contact until joining.
              </p>

              <p role="status" aria-live="polite" className="min-h-5 text-sm text-ink-secondary">
                {messageStatus}
              </p>

              {messageError !== null ? (
                <Alert variant="error" title="Could not update the thread">
                  {messageError}
                </Alert>
              ) : null}

              {detail.messages.length === 0 ? (
                <p className="text-sm leading-6 text-ink-secondary">
                  No messages on this candidate yet.
                </p>
              ) : (
                <ol className="space-y-3">
                  {detail.messages.map((message) => {
                    const fromSchool = message.sent_by_role === 'school';

                    return (
                      <MessageItem
                        key={message.id}
                        senderLabel={pipelineMessageSenderLabel(message.sent_by_role)}
                        body={message.message_body}
                        sentAt={message.sent_at}
                        incoming={!fromSchool}
                        seenAt={message.seen_at}
                        highlight={fromSchool}
                        markSeenBlocked={blocked}
                        markSeenPending={
                          markSeenMutation.isPending && markSeenMutation.variables === message.id
                        }
                        onMarkSeen={() => {
                          if (markSeenMutation.isPending || blocked) {
                            return;
                          }

                          setMessageStatus(null);
                          setMessageError(null);
                          markSeenMutation.mutate(message.id);
                        }}
                      />
                    );
                  })}
                </ol>
              )}

              <div className="border-t border-line pt-4">
                <MessageComposer
                  id="candidate-message"
                  label="Message teacher"
                  placeholder="Write a message for this candidate thread..."
                  submitLabel="Send message"
                  disabled={blocked}
                  disabledReason="This school account is blocked. Messages cannot be sent while blocked; existing messages stay readable."
                  onSubmit={async (message) => {
                    setMessageStatus(null);
                    setMessageError(null);
                    await sendMessageMutation.mutateAsync(message);
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function SchoolCandidatePage() {
  return (
    <RoleGuard role="school">
      <AppShell>
        <CandidateDetailContent />
      </AppShell>
    </RoleGuard>
  );
}
