'use client';

import type { MessageListResponse, TeacherRequest } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { MessageItem } from '@/components/messages/message-item';
import { RequestExpiry } from '@/components/requests/request-expiry';
import { RequestStatusBadge } from '@/components/requests/request-status-badge';
import { ShortCode } from '@/components/requests/short-code';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageLoader } from '@/components/ui/page-loader';
import { useSnackbar } from '@/components/ui/snackbar';
import { Spinner } from '@/components/ui/spinner';
import { ApiError, api } from '@/lib/api-client';
import {
  messageActionErrorMessage,
  replaceMessageInList,
  teacherRequestMessagesQueryKey,
} from '@/lib/messages';
import {
  formatClockTime,
  formatIstDate,
  formatIstDateTime,
  formatSalaryRange,
  interviewModeLabel,
  interviewStatusLabel,
  teacherStatusLabel,
} from '@/lib/requests';

interface RespondFeedback {
  variant: 'error' | 'warning';
  title: string;
  description: string;
}

function rejectionSourceLabel(source: TeacherRequest['rejection']['reason_source']): string {
  if (source === 'teacher') return 'You';
  if (source === 'school') return 'School';
  if (source === 'admin') return 'Admin';
  return 'Not specified';
}

function readOnlyGuidance(request: TeacherRequest): string {
  if (request.status === 'interested') {
    return 'You answered YES. The admin can see your interest; no further action is needed right now.';
  }
  if (request.status === 'expired') {
    return 'This request expired before a response was recorded. It cannot be answered now.';
  }
  if (request.status === 'rejected') {
    if (request.rejection.reason_source === 'teacher') {
      return 'You answered NO. This request is closed for you, with no penalty.';
    }
    if (request.responded_at === null) {
      return 'This request closed before you replied. It cannot be answered now.';
    }
    return 'This request was closed at a later stage. You cannot change your response here.';
  }
  return 'This request is now in the school process. You cannot change your response here.';
}

function TeacherRequestDetailContent() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const [respondFeedback, setRespondFeedback] = useState<RespondFeedback | null>(null);
  const [pendingResponse, setPendingResponse] = useState<'yes' | 'no' | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [threadStatus, setThreadStatus] = useState<string | null>(null);

  const requestQuery = useQuery({
    queryKey: ['teacher', 'requests', params.id],
    queryFn: () => api.teacher.requests.get(params.id),
  });

  const messagesKey = teacherRequestMessagesQueryKey(params.id);
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: () => api.teacher.requests.messages(params.id),
    enabled: requestQuery.isSuccess,
  });

  const markSeenMutation = useMutation({
    mutationFn: (messageId: string) => api.messages.markSeen(messageId),
    onSuccess: (updated) => {
      setThreadError(null);
      setThreadStatus('Message marked as seen.');
      queryClient.setQueryData<MessageListResponse>(messagesKey, (current) =>
        replaceMessageInList(current, updated),
      );
    },
    onError: async (error) => {
      setThreadStatus(null);

      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        setThreadError('This message is no longer available. The thread has been refreshed.');
        await messagesQuery.refetch();
        return;
      }

      setThreadError(
        messageActionErrorMessage(error, 'Could not mark the message as seen. Try again.'),
      );
    },
  });

  const respondMutation = useMutation({
    mutationFn: (response: 'yes' | 'no') => api.teacher.requests.respond(params.id, { response }),
    onSuccess: async (updated) => {
      setPendingResponse(null);
      setRespondFeedback(null);
      queryClient.setQueryData(['teacher', 'requests', params.id], updated);
      snackbar.success(
        updated.response === 'yes' ? 'Marked interested' : 'Marked not interested',
        updated.response === 'yes'
          ? 'The admin can now see that you are interested.'
          : 'This request is closed for you with no penalty.',
      );
      await queryClient.invalidateQueries({
        queryKey: ['teacher', 'requests'],
        exact: true,
      });
    },
    onError: async (error) => {
      setPendingResponse(null);

      if (error instanceof ApiError && error.code === 'INVALID_STAGE_TRANSITION') {
        setRespondFeedback({
          variant: 'warning',
          title: 'Request updated',
          description: 'This request can no longer be answered. The latest status is shown.',
        });
        await Promise.all([
          requestQuery.refetch(),
          queryClient.invalidateQueries({ queryKey: ['teacher', 'requests'], exact: true }),
        ]);
        return;
      }

      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        setRespondFeedback({
          variant: 'error',
          title: 'Request not found',
          description: 'This request is no longer available.',
        });
        await Promise.all([
          requestQuery.refetch(),
          queryClient.invalidateQueries({ queryKey: ['teacher', 'requests'], exact: true }),
        ]);
        return;
      }

      setRespondFeedback({
        variant: 'error',
        title: 'Could not send your response',
        description: error instanceof Error ? error.message : 'Try again in a moment.',
      });
    },
  });

  const request = requestQuery.data;

  if (requestQuery.isLoading) {
    return (
      <AppShell>
        <PageLoader label="Loading request" />
      </AppShell>
    );
  }

  if (requestQuery.isError) {
    const notFound = requestQuery.error instanceof ApiError && requestQuery.error.status === 404;

    return (
      <AppShell>
        <div className="space-y-4">
          <Alert variant="error" title={notFound ? 'Request not found' : 'Could not load request'}>
            {notFound
              ? 'This request does not exist or is not available to your account.'
              : 'Check your connection and try again.'}
          </Alert>
          <div className="flex flex-wrap gap-3">
            {!notFound ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void requestQuery.refetch()}
              >
                Try again
              </Button>
            ) : null}
            <Link
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
              href="/teacher/requests"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to requests
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  if (request === undefined) {
    return (
      <AppShell>
        <div className="space-y-4">
          <Alert variant="error" title="Request not found">
            This request is not available to your account.
          </Alert>
          <Link
            className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
            href="/teacher/requests"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to requests
          </Link>
        </div>
      </AppShell>
    );
  }

  const respondedAt = formatIstDateTime(request.responded_at);
  const rejectedAt = formatIstDateTime(request.rejection.rejected_at);
  const interviewDate = formatIstDate(request.interview?.date);
  const interviewTime = formatClockTime(request.interview?.time);
  const canRespond = request.status === 'sent';
  const statusLabel = teacherStatusLabel(request.status, request.rejection.reason_source);
  const messages = messagesQuery.data?.items ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="sticky top-0 z-20 space-y-3 rounded-card border border-line bg-surface/95 p-3 shadow-card backdrop-blur sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline"
              href="/teacher/requests"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to requests
            </Link>
            <RequestStatusBadge
              status={request.status}
              audience="teacher"
              reasonSource={request.rejection.reason_source}
            />
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
                Request details
              </p>
              <h1 className="break-words font-serif text-2xl font-semibold leading-tight text-primary sm:text-3xl">
                {request.requirement.title ?? 'Untitled requirement'}
              </h1>
            </div>
            {request.status === 'sent' && request.expires_at !== null ? (
              <RequestExpiry
                expiresAt={request.expires_at}
                onExpired={() => void requestQuery.refetch()}
                className="text-sm"
              />
            ) : null}
          </div>
        </header>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Requirement</h2>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Class
                </dt>
                <dd className="mt-1 text-sm text-ink">{request.requirement.class.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Subject
                </dt>
                <dd className="mt-1 text-sm text-ink">{request.requirement.subject.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  District
                </dt>
                <dd className="mt-1 text-sm text-ink">{request.requirement.district.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Salary range
                </dt>
                <dd className="mt-1 text-sm font-medium text-ink">
                  {formatSalaryRange(
                    request.requirement.salary_min,
                    request.requirement.salary_max,
                  )}
                </dd>
              </div>
              {request.requirement.hiring_type !== null ? (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Hiring type
                  </dt>
                  <dd className="mt-1 text-sm text-ink">{request.requirement.hiring_type}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  School
                </dt>
                <dd className="mt-1 text-sm text-ink">
                  {request.status === 'joined'
                    ? (request.school?.name ?? 'School name unavailable')
                    : 'School hidden until joined.'}
                </dd>
              </div>
            </dl>

            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Short code
              </p>
              <ShortCode code={request.short_code} />
              <p className="text-xs text-ink-muted">
                Match this code with the request message you received.
              </p>
            </div>
          </CardContent>
        </Card>

        {request.interview !== null ? (
          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-ink">Interview</h2>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Date
                  </dt>
                  <dd className="mt-1 text-sm text-ink">
                    {interviewDate ?? request.interview.date}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Time
                  </dt>
                  <dd className="mt-1 text-sm text-ink">
                    {interviewTime ?? request.interview.time}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Mode
                  </dt>
                  <dd className="mt-1 text-sm text-ink">
                    {interviewModeLabel(request.interview.mode)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Status
                  </dt>
                  <dd className="mt-1 text-sm text-ink">
                    {interviewStatusLabel(request.interview.status)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        ) : null}

        {request.status === 'rejected' ? (
          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-ink">Request outcome</h2>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Reason
                  </dt>
                  <dd className="mt-1 text-sm text-ink">
                    {request.rejection.reason ?? 'Not specified'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Source
                  </dt>
                  <dd className="mt-1 text-sm text-ink">
                    {rejectionSourceLabel(request.rejection.reason_source)}
                  </dd>
                </div>
                {rejectedAt !== null ? (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Rejected at
                    </dt>
                    <dd className="mt-1 text-sm text-ink">{rejectedAt} IST</dd>
                  </div>
                ) : null}
              </dl>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Your decision</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            {respondFeedback !== null ? (
              <Alert variant={respondFeedback.variant} title={respondFeedback.title}>
                {respondFeedback.description}
              </Alert>
            ) : null}

            {canRespond ? (
              <>
                <p className="text-sm leading-6 text-ink-secondary">
                  YES tells the admin you are interested. NO marks this request as not interested,
                  with no penalty. You can answer only once.
                </p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Button
                    type="button"
                    className="min-h-12 flex-1"
                    loading={respondMutation.isPending && respondMutation.variables === 'yes'}
                    disabled={respondMutation.isPending}
                    onClick={() => {
                      setRespondFeedback(null);
                      setPendingResponse('yes');
                    }}
                  >
                    YES, I am interested
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-12 flex-1"
                    loading={respondMutation.isPending && respondMutation.variables === 'no'}
                    disabled={respondMutation.isPending}
                    onClick={() => {
                      setRespondFeedback(null);
                      setPendingResponse('no');
                    }}
                  >
                    NO, not interested
                  </Button>
                </div>
              </>
            ) : (
              <Alert variant="info" title={statusLabel}>
                {readOnlyGuidance(request)}
              </Alert>
            )}

            {respondedAt !== null ? (
              <p className="text-xs text-ink-secondary">
                Your response was recorded {respondedAt} IST.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Messages</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm leading-6 text-ink-secondary">
              Messages from the school and the admin team appear here. You can mark messages as
              seen, but replies are handled by the admin team.
            </p>

            <p role="status" aria-live="polite" className="min-h-5 text-sm text-ink-secondary">
              {threadStatus}
            </p>

            {threadError !== null ? (
              <Alert variant="error" title="Could not update the message">
                {threadError}
              </Alert>
            ) : null}

            {messagesQuery.isLoading ? (
              <p role="status" className="flex items-center gap-2 text-sm text-ink-secondary">
                <Spinner className="size-4" />
                Loading messages...
              </p>
            ) : messagesQuery.isError ? (
              <Alert variant="error" title="Could not load messages">
                <p>
                  {messagesQuery.error instanceof ApiError &&
                  messagesQuery.error.code === 'NOT_FOUND'
                    ? 'Messages are not available for this request.'
                    : 'Check your connection and try again.'}
                </p>
                {messagesQuery.error instanceof ApiError &&
                messagesQuery.error.code === 'NOT_FOUND' ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3 min-h-11"
                    onClick={() => void messagesQuery.refetch()}
                  >
                    Try again
                  </Button>
                )}
              </Alert>
            ) : messages.length === 0 ? (
              <p className="text-sm leading-6 text-ink-secondary">
                No messages on this request yet.
              </p>
            ) : (
              <ol className="space-y-3">
                {messages.map((message) => (
                  <MessageItem
                    key={message.id}
                    body={message.message_body}
                    sentAt={message.sent_at}
                    incoming
                    seenAt={message.seen_at}
                    markSeenPending={
                      markSeenMutation.isPending && markSeenMutation.variables === message.id
                    }
                    onMarkSeen={() => {
                      if (markSeenMutation.isPending) {
                        return;
                      }

                      setThreadStatus(null);
                      setThreadError(null);
                      markSeenMutation.mutate(message.id);
                    }}
                  />
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <ConfirmDialog
          open={pendingResponse !== null}
          title={pendingResponse === 'no' ? 'Send NO response?' : 'Send YES response?'}
          description={
            pendingResponse === 'no'
              ? 'This tells the admin you are not interested and closes the request for you with no penalty. You cannot change your response after sending.'
              : 'This tells the admin you are interested. You can answer only once and cannot change your response after sending.'
          }
          confirmLabel={pendingResponse === 'no' ? 'Send NO response' : 'Send YES response'}
          cancelLabel="Go back"
          tone={pendingResponse === 'no' ? 'danger' : 'primary'}
          loading={respondMutation.isPending}
          onCancel={() => {
            if (!respondMutation.isPending) {
              setPendingResponse(null);
            }
          }}
          onConfirm={() => {
            if (pendingResponse !== null && !respondMutation.isPending) {
              respondMutation.mutate(pendingResponse);
            }
          }}
        >
          <p className="font-semibold text-ink">
            {request.requirement.title ?? 'Untitled requirement'}
          </p>
          <p>
            {request.requirement.class.name} · {request.requirement.subject.name} ·{' '}
            {request.requirement.district.name}
          </p>
        </ConfirmDialog>
      </div>
    </AppShell>
  );
}

export default function TeacherRequestDetailPage() {
  return (
    <RoleGuard role="teacher">
      <TeacherRequestDetailContent />
    </RoleGuard>
  );
}
