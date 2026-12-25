'use client';

import type {
  AdminMessageInboxItem,
  AdminMessageInboxQuery,
  AdminMessageListQuery,
  AdminMessageThreadKind,
  Message,
  MessageListResponse,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare } from 'lucide-react';
import { useEffect, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { RoleGuard } from '@/components/auth-guard';
import { MessageItem } from '@/components/messages/message-item';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { ApiError, api } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/requests';
import { cn } from '@/lib/utils';

type KindFilter = '' | AdminMessageThreadKind;
type UnreadFilter = '' | 'true' | 'false';

const threadsQueryKey = ['admin', 'message-threads'] as const;

function threadKey(thread: AdminMessageInboxItem): string {
  return `${thread.requirement.id}:${thread.requirement_teacher_id ?? 'requirement'}`;
}

function formatStatus(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function actionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'NOT_FOUND') {
      return 'This conversation is no longer available. Refresh the conversation list.';
    }

    return error.message;
  }

  return fallback;
}

function senderLabelFor(
  message: Message,
  thread: AdminMessageInboxItem,
  viewerId: string | undefined,
): string {
  if (viewerId !== undefined && message.sent_by === viewerId) {
    return 'You';
  }

  if (message.to_role === 'admin') {
    return 'School';
  }

  if (message.to_role === 'school') {
    return 'Admin team';
  }

  if (thread.thread_kind === 'requirement') {
    return 'School';
  }

  return 'To teacher';
}

function ThreadPane({
  thread,
  viewerId,
  onBack,
  onThreadSeen,
  onMessageSeen,
}: {
  thread: AdminMessageInboxItem;
  viewerId: string | undefined;
  onBack: () => void;
  onThreadSeen: (key: string) => void;
  onMessageSeen: (key: string) => void;
}) {
  const queryClient = useQueryClient();
  const key = threadKey(thread);
  const detailKey = [
    'admin',
    'message-thread',
    thread.requirement.id,
    thread.requirement_teacher_id,
  ] as const;
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [markedLocally, setMarkedLocally] = useState(false);

  useEffect(() => {
    if (thread.unread_count > 0) {
      setMarkedLocally(false);
    }
  }, [thread.unread_count]);

  const messagesQuery = useQuery({
    queryKey: detailKey,
    queryFn: () => {
      const query: AdminMessageListQuery = {
        requirement_id: thread.requirement.id,
        ...(thread.requirement_teacher_id === null
          ? {}
          : { requirement_teacher_id: thread.requirement_teacher_id }),
      };

      return api.admin.messages.list(query);
    },
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const threadSeenMutation = useMutation({
    mutationFn: () =>
      api.admin.messages.markThreadSeen({
        requirement_id: thread.requirement.id,
        ...(thread.requirement_teacher_id === null
          ? {}
          : { requirement_teacher_id: thread.requirement_teacher_id }),
      }),
    onSuccess: (result) => {
      setActionError(null);
      setMarkedLocally(true);
      setActionStatus(
        result.marked_count > 0
          ? `Marked ${result.marked_count} ${result.marked_count === 1 ? 'message' : 'messages'} as seen.`
          : 'This conversation is already marked as seen.',
      );

      if (result.seen_at !== null) {
        const seenAt = result.seen_at;
        queryClient.setQueryData<MessageListResponse>(detailKey, (current) => {
          if (current === undefined) {
            return current;
          }

          return {
            items: current.items.map((message) =>
              message.to_role === 'admin' && message.seen_at === null
                ? { ...message, seen_at: seenAt }
                : message,
            ),
          };
        });
      }

      onThreadSeen(key);
      void queryClient.invalidateQueries({ queryKey: threadsQueryKey });
    },
    onError: (error) => {
      setActionStatus(null);
      setActionError(
        actionErrorMessage(error, 'Could not mark this conversation as seen. Try again.'),
      );
    },
  });

  const markSeenMutation = useMutation({
    mutationFn: (messageId: string) => api.messages.markSeen(messageId),
    onSuccess: (updated) => {
      setActionError(null);
      setActionStatus('Message marked as seen.');

      const previous = queryClient
        .getQueryData<MessageListResponse>(detailKey)
        ?.items.find((message) => message.id === updated.id);
      const becameSeen =
        previous !== undefined &&
        previous.to_role === 'admin' &&
        previous.seen_at === null &&
        updated.seen_at !== null;

      queryClient.setQueryData<MessageListResponse>(detailKey, (current) => {
        if (current === undefined) {
          return current;
        }

        return {
          items: current.items.map((message) =>
            message.id === updated.id ? updated : message,
          ),
        };
      });

      if (becameSeen) {
        onMessageSeen(key);
      }

      void queryClient.invalidateQueries({ queryKey: threadsQueryKey });
    },
    onError: (error) => {
      setActionStatus(null);
      setActionError(actionErrorMessage(error, 'Could not mark this message as seen. Try again.'));
    },
  });

  const messages = messagesQuery.data?.items ?? [];
  const allSeen = markedLocally || thread.unread_count === 0;

  function handleThreadSeen(): void {
    if (threadSeenMutation.isPending || allSeen) {
      return;
    }

    setActionError(null);
    setActionStatus(null);
    threadSeenMutation.mutate();
  }

  return (
    <div className="rounded-card border border-line bg-surface">
      <div className="space-y-3 border-b border-line p-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11 lg:hidden"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Conversations
        </Button>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words font-serif text-xl font-semibold leading-snug text-primary sm:text-2xl">
                {thread.requirement.title ?? 'Untitled requirement'}
              </h2>
              <span className="shrink-0 rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                {formatStatus(thread.requirement.status)}
              </span>
            </div>
            <p className="break-words text-sm text-ink-secondary">
              {thread.school.name ?? 'School unavailable'}
              {thread.teacher !== null
                ? ` · Candidate: ${thread.teacher.full_name} (${thread.teacher.teacher_code})`
                : ' · Requirement-level conversation'}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            loading={threadSeenMutation.isPending}
            disabled={allSeen || threadSeenMutation.isPending}
            onClick={handleThreadSeen}
          >
            {allSeen ? 'All messages seen' : 'Mark conversation as seen'}
          </Button>
        </div>

        <p role="status" aria-live="polite" className="min-h-5 text-sm text-ink-secondary">
          {actionStatus}
        </p>

        {actionError !== null ? (
          <Alert variant="error" title="Could not update this conversation">
            {actionError}
          </Alert>
        ) : null}
      </div>

      <div className="p-4">
        {messagesQuery.isLoading ? <PageLoader label="Loading conversation" /> : null}

        {messagesQuery.isError ? (
          <Alert
            variant="error"
            title={
              messagesQuery.error instanceof ApiError &&
              messagesQuery.error.code === 'NOT_FOUND'
                ? 'Conversation not found'
                : 'Could not load this conversation'
            }
          >
            <p>
              {messagesQuery.error instanceof ApiError
                ? messagesQuery.error.code === 'NOT_FOUND'
                  ? 'This conversation is no longer available. Return to the conversation list.'
                  : messagesQuery.error.message
                : 'Check your connection and try again.'}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3 min-h-11"
              onClick={() => void messagesQuery.refetch()}
            >
              Try again
            </Button>
          </Alert>
        ) : null}

        {messagesQuery.isSuccess && messages.length === 0 ? (
          <p className="text-sm leading-6 text-ink-secondary">
            No messages in this conversation yet.
          </p>
        ) : null}

        {messages.length > 0 ? (
          <ol className="space-y-3">
            {messages.map((message) => {
              const isOwn = viewerId !== undefined && message.sent_by === viewerId;
              const incoming = message.to_role === 'admin';

              return (
                <MessageItem
                  key={message.id}
                  senderLabel={senderLabelFor(message, thread, viewerId)}
                  body={message.message_body}
                  sentAt={message.sent_at}
                  incoming={incoming}
                  seenAt={message.seen_at}
                  highlight={isOwn}
                  markSeenPending={
                    markSeenMutation.isPending && markSeenMutation.variables === message.id
                  }
                  onMarkSeen={() => {
                    if (markSeenMutation.isPending) {
                      return;
                    }

                    setActionStatus(null);
                    setActionError(null);
                    markSeenMutation.mutate(message.id);
                  }}
                />
              );
            })}
          </ol>
        ) : null}

        <p className="mt-4 border-t border-line pt-4 text-xs leading-5 text-ink-muted">
          This inbox is read-only. New messages are composed from the requirement or candidate
          screens.
        </p>
      </div>
    </div>
  );
}

function AdminMessagesContent() {
  const { user } = useAuth();
  const viewerId = user?.user_id;
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<KindFilter>('');
  const [unread, setUnread] = useState<UnreadFilter>('');
  const [page, setPage] = useState(1);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<AdminMessageInboxItem | null>(null);

  function clearSelection(): void {
    setSelectedKey(null);
    setSelectedSnapshot(null);
  }

  function resetFilters(): void {
    setSearch('');
    setKind('');
    setUnread('');
    setPage(1);
    clearSelection();
  }

  function handleSearchChange(value: string): void {
    setSearch(value);
    setPage(1);
    clearSelection();
  }

  function handleKindChange(value: string): void {
    setKind(value === 'requirement' || value === 'candidate' ? value : '');
    setPage(1);
    clearSelection();
  }

  function handleUnreadChange(value: string): void {
    setUnread(value === 'true' || value === 'false' ? value : '');
    setPage(1);
    clearSelection();
  }

  function handlePageChange(nextPage: number): void {
    setPage(Math.max(1, nextPage));
    clearSelection();
  }

  const query: AdminMessageInboxQuery = {
    ...(search.trim() === '' ? {} : { q: search.trim() }),
    ...(kind === '' ? {} : { kind }),
    ...(unread === '' ? {} : { unread }),
    page,
    limit: 25,
  };

  const threadsQuery = useQuery({
    queryKey: ['admin', 'message-threads', query],
    queryFn: () => api.admin.messages.listThreads(query),
  });

  const items = threadsQuery.data?.items ?? [];
  const pagination = threadsQuery.data?.pagination;
  const activeCount =
    (search.trim() === '' ? 0 : 1) + (kind === '' ? 0 : 1) + (unread === '' ? 0 : 1);

  const selectedThread =
    selectedKey === null
      ? null
      : (items.find((item) => threadKey(item) === selectedKey) ?? selectedSnapshot);

  function handleThreadSeen(key: string): void {
    setSelectedSnapshot((current) => {
      if (current === null || threadKey(current) !== key) {
        return current;
      }

      return { ...current, unread_count: 0 };
    });
  }

  function handleMessageSeen(key: string): void {
    setSelectedSnapshot((current) => {
      if (current === null || threadKey(current) !== key) {
        return current;
      }

      return { ...current, unread_count: Math.max(0, current.unread_count - 1) };
    });
  }

  function selectThread(item: AdminMessageInboxItem): void {
    setSelectedKey(threadKey(item));
    setSelectedSnapshot(item);
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Admin
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            Messages
          </h1>
          <p className="max-w-3xl text-base leading-7 text-ink-secondary">
            Existing requirement and candidate conversations. Open a conversation to read it;
            marking messages as seen is always explicit.
          </p>
        </header>

        <FilterPanel
          activeCount={activeCount}
          onClear={resetFilters}
          title="Conversation filters"
        >
          <FormField id="admin-messages-search" label="Search">
            <Input
              value={search}
              placeholder="Requirement, school, teacher or code"
              onChange={(event) => handleSearchChange(event.target.value)}
            />
          </FormField>
          <FormField id="admin-messages-kind" label="Conversation type">
            <Select
              value={kind}
              onChange={(event) => handleKindChange(event.target.value)}
            >
              <option value="">All types</option>
              <option value="requirement">Requirement-level</option>
              <option value="candidate">Candidate</option>
            </Select>
          </FormField>
          <FormField id="admin-messages-unread" label="Unread">
            <Select
              value={unread}
              onChange={(event) => handleUnreadChange(event.target.value)}
            >
              <option value="">Any unread state</option>
              <option value="true">Unread only</option>
              <option value="false">Read only</option>
            </Select>
          </FormField>
        </FilterPanel>

        {threadsQuery.isLoading ? <PageLoader label="Loading conversations" /> : null}

        {threadsQuery.isError && threadsQuery.data === undefined ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load conversations">
              {threadsQuery.error instanceof ApiError
                ? threadsQuery.error.message
                : 'Refresh the page and try again.'}
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void threadsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {threadsQuery.isError && threadsQuery.data !== undefined ? (
          <Alert variant="warning" title="Could not refresh conversations">
            The list below may be out of date. Try again.
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-2 min-h-11"
              onClick={() => void threadsQuery.refetch()}
            >
              Retry
            </Button>
          </Alert>
        ) : null}

        {threadsQuery.data !== undefined ? (
          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <section
              aria-label="Conversations"
              className={cn('min-w-0 space-y-3', selectedThread !== null && 'hidden lg:block')}
            >
              {items.length === 0 ? (
                <Alert
                  variant="info"
                  title={
                    activeCount > 0 ? 'No conversations match these filters' : 'No conversations yet'
                  }
                >
                  {activeCount > 0 ? (
                    <p>Try different filters or clear them.</p>
                  ) : (
                    <p>
                      Conversations started from requirement or candidate screens will appear
                      here.
                    </p>
                  )}
                  {activeCount > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3 min-h-11"
                      onClick={resetFilters}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                </Alert>
              ) : (
                <ul className="space-y-2">
                  {items.map((item) => {
                    const key = threadKey(item);
                    const selected = selectedKey === key;
                    const lastTime = formatIstDateTime(item.last_message_at);

                    return (
                      <li key={key}>
                        <button
                          type="button"
                          aria-current={selected ? 'true' : undefined}
                          className={cn(
                            'w-full rounded-card border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 sm:p-4',
                            selected
                              ? 'border-primary bg-primary-soft/50'
                              : 'border-line bg-surface hover:bg-subtle',
                          )}
                          onClick={() => selectThread(item)}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-semibold text-ink">
                                {item.requirement.title ?? 'Untitled requirement'}
                              </p>
                              <p className="mt-0.5 break-words text-xs text-ink-secondary">
                                {item.school.name ?? 'School unavailable'}
                              </p>
                              <p className="mt-0.5 break-words text-xs text-ink-muted">
                                {item.teacher !== null
                                  ? `${item.teacher.full_name} · ${item.teacher.teacher_code}`
                                  : 'Requirement-level conversation'}
                              </p>
                            </div>
                            {item.unread_count > 0 ? (
                              <span
                                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent-text"
                                aria-label={`${item.unread_count} unread ${item.unread_count === 1 ? 'message' : 'messages'}`}
                              >
                                <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                                {item.unread_count}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-2 line-clamp-2 break-words text-sm leading-5 text-ink-secondary">
                            {item.last_message_preview === ''
                              ? 'No message preview available.'
                              : item.last_message_preview}
                          </p>
                          <p className="mt-2 text-xs text-ink-muted">
                            {lastTime === null ? 'Time unavailable' : `${lastTime} IST`}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {pagination !== undefined && pagination.total_pages > 1 ? (
                <div className="flex items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={page <= 1}
                    onClick={() => handlePageChange(page - 1)}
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
                    disabled={page >= pagination.total_pages}
                    onClick={() => handlePageChange(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </section>

            <section
              aria-label="Conversation"
              className={cn('min-w-0', selectedThread === null && 'hidden lg:block')}
            >
              {selectedThread === null ? (
                <Card>
                  <CardContent className="flex min-h-64 flex-col items-center justify-center gap-3 pt-6 text-center">
                    <MessageSquare aria-hidden="true" className="size-8 text-ink-muted" />
                    <div className="space-y-1">
                      <p className="font-semibold text-ink">Select a conversation</p>
                      <p className="text-sm leading-6 text-ink-secondary">
                        Choose a conversation from the list to read its messages. Opening a
                        conversation does not mark it as seen.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <ThreadPane
                  key={threadKey(selectedThread)}
                  thread={selectedThread}
                  viewerId={viewerId}
                  onBack={clearSelection}
                  onThreadSeen={handleThreadSeen}
                  onMessageSeen={handleMessageSeen}
                />
              )}
            </section>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function AdminMessagesPage() {
  return (
    <RoleGuard role="admin">
      <AdminMessagesContent />
    </RoleGuard>
  );
}
