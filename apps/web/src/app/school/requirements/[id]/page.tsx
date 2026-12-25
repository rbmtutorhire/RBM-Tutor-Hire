'use client';

import type { MessageListResponse } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, Pencil, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type KeyboardEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { MessageComposer } from '@/components/messages/message-composer';
import { MessageItem } from '@/components/messages/message-item';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { PipelineCandidateCard } from '@/components/school/pipeline-candidate-card';
import { SchoolStatusCard } from '@/components/school/school-status-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { Spinner } from '@/components/ui/spinner';
import { api, ApiError } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';
import {
  appendMessageToList,
  messageActionErrorMessage,
  replaceMessageInList,
  schoolRequirementMessagesQueryKey,
} from '@/lib/messages';
import {
  countPipelineByTab,
  filterPipelineByTab,
  schoolPipelineQueryKey,
  schoolPipelineTab,
  schoolPipelineTabs,
  type SchoolPipelineTabId,
} from '@/lib/school-pipeline';
import { cn } from '@/lib/utils';

function notesLoadErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'NOT_FOUND') {
      return 'Requirement notes are not available for this requirement.';
    }

    if (error.code === 'ONBOARDING_INCOMPLETE') {
      return 'Finish onboarding before opening requirement notes.';
    }
  }

  return 'Check your connection and try again.';
}

function SchoolRequirementPipelineContent() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<SchoolPipelineTabId>('candidates');
  const [threadError, setThreadError] = useState<string | null>(null);
  const [threadStatus, setThreadStatus] = useState<string | null>(null);
  const { stateNameById } = useLocationNames();

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const requirementQuery = useQuery({
    queryKey: ['requirements', params.id],
    queryFn: () => api.requirements.get(params.id),
  });
  const pipelineQuery = useQuery({
    queryKey: schoolPipelineQueryKey(params.id),
    queryFn: () => api.school.pipeline.list(params.id),
  });
  const notesKey = schoolRequirementMessagesQueryKey(params.id);
  const notesQuery = useQuery({
    queryKey: notesKey,
    queryFn: () => api.school.requirements.messages.list(params.id),
    enabled: meQuery.isSuccess && requirementQuery.isSuccess,
  });

  const markSeenMutation = useMutation({
    mutationFn: (messageId: string) => api.messages.markSeen(messageId),
    onSuccess: (updated) => {
      setThreadError(null);
      setThreadStatus('Note marked as seen.');
      queryClient.setQueryData<MessageListResponse>(notesKey, (current) =>
        replaceMessageInList(current, updated),
      );
    },
    onError: async (error) => {
      setThreadStatus(null);

      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        setThreadError('This note is no longer available. The thread has been refreshed.');
        await notesQuery.refetch();
        return;
      }

      if (error instanceof ApiError && error.code === 'SCHOOL_BLOCKED') {
        setThreadError(messageActionErrorMessage(error, 'Could not mark the note as seen.'));
        await meQuery.refetch();
        return;
      }

      setThreadError(
        messageActionErrorMessage(error, 'Could not mark the note as seen. Try again.'),
      );
    },
  });

  const sendNoteMutation = useMutation({
    mutationFn: (message: string) =>
      api.school.requirements.messages.create(params.id, { to_role: 'admin', message }),
    onSuccess: (created) => {
      setThreadError(null);
      setThreadStatus('Note sent to the admin team.');
      queryClient.setQueryData<MessageListResponse>(notesKey, (current) =>
        appendMessageToList(current, created),
      );
    },
    onError: async (error) => {
      setThreadStatus(null);

      if (
        error instanceof ApiError &&
        (error.code === 'SCHOOL_BLOCKED' || error.code === 'ONBOARDING_INCOMPLETE')
      ) {
        await meQuery.refetch();
        return;
      }

      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        await requirementQuery.refetch();
      }
    },
  });

  if (meQuery.isLoading || requirementQuery.isLoading || pipelineQuery.isLoading) {
    return <PageLoader label="Loading pipeline" />;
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

  const school = meQuery.data?.school;
  const requirement = requirementQuery.data;

  if (school === undefined || requirement === undefined) {
    return (
      <Alert variant="error" title="School profile missing">
        Contact the admin team before opening a requirement pipeline.
      </Alert>
    );
  }

  const items = pipelineQuery.data?.items ?? [];
  const counts = countPipelineByTab(items);
  const activeDefinition = schoolPipelineTab(activeTab);
  const visibleItems = pipelineQuery.isSuccess ? filterPipelineByTab(items, activeTab) : [];
  const viewerId = meQuery.data?.user.user_id;
  const notes = notesQuery.data?.items ?? [];
  const blocked = school.is_active === false;

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % schoolPipelineTabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + schoolPipelineTabs.length) % schoolPipelineTabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = schoolPipelineTabs.length - 1;
    }

    if (nextIndex === null) return;

    event.preventDefault();
    const nextTab = schoolPipelineTabs[nextIndex];
    if (nextTab === undefined) return;
    setActiveTab(nextTab.id);
    document.getElementById(`pipeline-tab-${nextTab.id}`)?.focus();
  }

  return (
    <div className="space-y-7">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            href="/school/requirements"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to requirements
          </Link>
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-subtle"
            href={`/school/requirements/${requirement.id}/edit`}
          >
            <Pencil aria-hidden="true" className="size-4" />
            Edit requirement
          </Link>
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          Requirement pipeline
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-primary">
            {requirement.title ?? 'Untitled requirement'}
          </h1>
          <RequirementStatusBadge status={requirement.status} />
        </div>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          {requirement.subject.name} · {requirement.class.name} ·{' '}
          {formatDistrictState(
            requirement.district.name,
            stateNameById.get(requirement.district.state_id),
          )}
        </p>
      </header>

      <SchoolStatusCard school={school} />

      <Card className="max-w-3xl">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <MessageSquare aria-hidden="true" className="size-5 shrink-0 text-primary" />
            <h2 className="text-lg font-semibold text-ink">Requirement notes</h2>
          </div>
          <p className="text-sm leading-6 text-ink-secondary">
            Message the admin team about this requirement. Candidate-specific conversations stay on
            each candidate&apos;s page.
          </p>

          <p role="status" aria-live="polite" className="min-h-5 text-sm text-ink-secondary">
            {threadStatus}
          </p>

          {threadError !== null ? (
            <Alert variant="error" title="Could not update the note">
              {threadError}
            </Alert>
          ) : null}

          {notesQuery.isLoading ? (
            <p role="status" className="flex items-center gap-2 text-sm text-ink-secondary">
              <Spinner className="size-4" />
              Loading requirement notes...
            </p>
          ) : notesQuery.isError ? (
            <Alert variant="error" title="Could not load requirement notes">
              <p>{notesLoadErrorMessage(notesQuery.error)}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 min-h-11"
                onClick={() => void notesQuery.refetch()}
              >
                Try again
              </Button>
            </Alert>
          ) : notes.length === 0 ? (
            <p className="text-sm leading-6 text-ink-secondary">
              No notes on this requirement yet.
            </p>
          ) : (
            <ol className="space-y-3">
              {notes.map((note) => {
                const isOwn = viewerId !== undefined && note.sent_by === viewerId;

                return (
                  <MessageItem
                    key={note.id}
                    senderLabel={isOwn ? 'Your school' : 'Admin team'}
                    body={note.message_body}
                    sentAt={note.sent_at}
                    incoming={!isOwn}
                    seenAt={note.seen_at}
                    highlight={isOwn}
                    markSeenBlocked={blocked}
                    markSeenPending={
                      markSeenMutation.isPending && markSeenMutation.variables === note.id
                    }
                    onMarkSeen={() => {
                      if (markSeenMutation.isPending || blocked) {
                        return;
                      }

                      setThreadStatus(null);
                      setThreadError(null);
                      markSeenMutation.mutate(note.id);
                    }}
                  />
                );
              })}
            </ol>
          )}

          <div className="border-t border-line pt-4">
            <MessageComposer
              id="requirement-note"
              label="Note to admin"
              placeholder="Write a note for the admin team..."
              submitLabel="Send note"
              disabled={blocked}
              disabledReason="This school account is blocked. Notes cannot be sent while blocked; existing notes stay readable."
              onSubmit={async (message) => {
                setThreadStatus(null);
                setThreadError(null);
                await sendNoteMutation.mutateAsync(message);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {pipelineQuery.isError ? (
        <Alert variant="error" title="Could not load the pipeline">
          <p>Refresh the page and try again.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 min-h-11"
            onClick={() => void pipelineQuery.refetch()}
          >
            Try again
          </Button>
        </Alert>
      ) : null}

      {pipelineQuery.isSuccess ? (
        <>
          <div
            aria-label="Pipeline stages"
            className="grid grid-cols-2 gap-1 rounded-card border border-line bg-surface p-1.5 shadow-[0_8px_24px_rgb(15_23_42/0.04)] sm:flex sm:flex-wrap"
            role="tablist"
          >
            {schoolPipelineTabs.map((tab, index) => {
              const selected = tab.id === activeTab;
              const count = counts[tab.id];
              const countLabel = `${count} ${count === 1 ? 'candidate' : 'candidates'}`;

              return (
                <button
                  key={tab.id}
                  aria-controls="pipeline-panel"
                  aria-label={`${tab.label}: ${countLabel}`}
                  aria-selected={selected}
                  className={cn(
                    'relative inline-flex min-h-11 items-center justify-between gap-2 rounded-control border-b-2 px-3 py-2 text-left text-sm font-semibold transition-colors sm:justify-center',
                    selected
                      ? 'border-accent bg-primary-soft text-primary'
                      : 'border-transparent text-ink-secondary hover:bg-subtle hover:text-ink',
                  )}
                  id={`pipeline-tab-${tab.id}`}
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  <span className="break-words">{tab.label}</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                      selected ? 'bg-surface text-primary' : 'bg-subtle text-ink-secondary',
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            aria-labelledby={`pipeline-tab-${activeTab}`}
            id="pipeline-panel"
            role="tabpanel"
            tabIndex={0}
          >
            {items.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary">
                    <UsersRound aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold text-ink">
                      No candidates in this pipeline
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-ink-secondary">
                      Candidates appear here after the admin team sends an interested teacher to
                      this requirement.
                      {school.is_active === false
                        ? ' You can still read this pipeline while your account is blocked.'
                        : ''}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : visibleItems.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary">
                    <UsersRound aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold text-ink">
                      No candidates in {activeDefinition.label.toLowerCase()}
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-ink-secondary">
                      Choose another stage tab above to see candidates at a different stage.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {visibleItems.map((card) => (
                  <PipelineCandidateCard key={card.id} card={card} requirementId={requirement.id} />
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function SchoolRequirementPipelinePage() {
  return (
    <RoleGuard role="school">
      <AppShell>
        <SchoolRequirementPipelineContent />
      </AppShell>
    </RoleGuard>
  );
}
