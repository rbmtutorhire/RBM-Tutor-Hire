'use client';

import type {
  NotificationHistoryItem,
  NotificationHistoryListResponse,
  NotificationRole,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { api, ApiError } from '@/lib/api-client';
import {
  notificationsHistoryPrefix,
  notificationsHistoryQueryKey,
  notificationsUnreadPrefix,
  notificationsUnreadQueryKey,
  NOTIFICATIONS_PAGE_SIZE,
  safeNotificationDeepLink,
} from '@/lib/notifications';
import { formatIstDateTime } from '@/lib/requests';
import { cn } from '@/lib/utils';

function historyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message.length > 0 ? error.message : 'Try again in a moment.';
  }

  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'Try again in a moment.';
}

function NotificationListSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-3">
      <span className="sr-only">Loading notifications</span>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="rounded-card border border-line bg-surface p-4 sm:p-5"
          aria-hidden="true"
        >
          <div className="h-4 w-24 animate-pulse rounded bg-subtle motion-reduce:animate-none" />
          <div className="mt-3 h-5 w-2/3 animate-pulse rounded bg-subtle motion-reduce:animate-none" />
          <div className="mt-3 h-4 w-full animate-pulse rounded bg-subtle motion-reduce:animate-none" />
          <div className="mt-2 h-4 w-4/5 animate-pulse rounded bg-subtle motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

function NotificationCard({
  item,
  role,
  actionPending,
  markReadPending,
  openPending,
  onMarkRead,
  onOpen,
}: {
  item: NotificationHistoryItem;
  role: NotificationRole;
  actionPending: boolean;
  markReadPending: boolean;
  openPending: boolean;
  onMarkRead: () => void;
  onOpen: (href: string) => void;
}) {
  const unread = item.read_at === null;
  const link = safeNotificationDeepLink(role, item.deep_link);
  const timestamp = formatIstDateTime(item.sent_at ?? item.created_at);

  return (
    <li>
      <Card
        className={cn(
          'relative overflow-hidden border-line',
          unread && 'border-primary/30 bg-primary-soft/30',
        )}
      >
        {unread ? (
          <span
            aria-hidden="true"
            className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-accent"
          />
        ) : null}
        <CardContent className="space-y-3 p-4 pl-5 sm:p-5 sm:pl-6">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
                unread ? 'bg-accent-soft text-accent-text' : 'bg-subtle text-ink-secondary',
              )}
            >
              {unread ? 'Unread' : 'Read'}
            </span>
            <span className="text-xs text-ink-muted tabular-nums">
              {timestamp === null ? 'Time unavailable' : `${timestamp} IST`}
            </span>
          </div>

          <div className="space-y-1.5">
            <h2 className="break-words text-base font-semibold leading-6 text-ink sm:text-lg">
              {item.title}
            </h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink-secondary">
              {item.body}
            </p>
          </div>

          {unread || link !== null ? (
            <div className="flex flex-wrap gap-2">
              {unread ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  loading={markReadPending}
                  disabled={actionPending}
                  onClick={onMarkRead}
                >
                  Mark read
                </Button>
              ) : null}
              {link !== null ? (
                unread ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="min-h-11"
                    loading={openPending}
                    disabled={actionPending}
                    leadingIcon={<ArrowUpRight aria-hidden="true" className="size-4" />}
                    onClick={() => onOpen(link)}
                  >
                    Open
                  </Button>
                ) : (
                  <Link
                    href={link}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    Open
                    <ArrowUpRight aria-hidden="true" className="size-4" />
                  </Link>
                )
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </li>
  );
}

export function NotificationHistory({
  role,
  description,
}: {
  role: NotificationRole;
  description: string;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [user?.user_id]);

  useEffect(() => {
    setActionError(null);
  }, [page]);

  const userId = user?.user_id;
  const enabled = user !== null && user.role === role && userId !== undefined;
  const historyKey = notificationsHistoryQueryKey(userId, page);
  const historyQuery = useQuery({
    queryKey: historyKey,
    queryFn: () => api.notifications.list({ page, limit: NOTIFICATIONS_PAGE_SIZE }),
    enabled,
  });

  const markReadMutation = useMutation({
    mutationFn: ({ id }: { id: string; navigateTo?: string }) => api.notifications.markRead(id),
    onSuccess: async (updated, variables) => {
      setActionError(null);

      if (variables.navigateTo !== undefined) {
        void queryClient.invalidateQueries({ queryKey: notificationsUnreadPrefix });
        void queryClient.invalidateQueries({ queryKey: notificationsHistoryPrefix });
        router.push(variables.navigateTo);
        return;
      }

      queryClient.setQueryData<NotificationHistoryListResponse>(historyKey, (current) => {
        if (current === undefined) {
          return current;
        }

        const wasUnread = current.items.some(
          (item) => item.id === updated.id && item.read_at === null,
        );

        return {
          ...current,
          items: current.items.map((item) => (item.id === updated.id ? updated : item)),
          unread_count: wasUnread ? Math.max(0, current.unread_count - 1) : current.unread_count,
        };
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationsUnreadPrefix }),
        queryClient.invalidateQueries({ queryKey: notificationsHistoryPrefix }),
      ]);
      setStatusMessage('Notification marked as read.');
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') {
        setActionError('This notification is no longer available. The list has been refreshed.');
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: notificationsHistoryPrefix }),
          queryClient.invalidateQueries({ queryKey: notificationsUnreadPrefix }),
        ]);
        return;
      }

      setActionError(historyErrorMessage(error));
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => api.notifications.readAll(),
    onSuccess: async (result) => {
      setActionError(null);
      queryClient.setQueryData(notificationsUnreadQueryKey(userId), result.unread_count);
      await queryClient.invalidateQueries({ queryKey: notificationsHistoryPrefix });
      setStatusMessage(
        result.updated_count === 0
          ? 'All notifications were already read.'
          : `${result.updated_count} ${
              result.updated_count === 1 ? 'notification' : 'notifications'
            } marked as read.`,
      );
    },
    onError: (error) => {
      setActionError(historyErrorMessage(error));
    },
  });

  const data = historyQuery.data;
  const actionPending = markReadMutation.isPending || markAllMutation.isPending;
  const pagination = data?.pagination;
  const showPagination = pagination !== undefined && (pagination.total_pages > 1 || page > 1);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="space-y-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
            Account updates
          </p>
          <h1 className="mt-1 break-words font-serif text-3xl font-semibold leading-tight text-primary sm:text-4xl">
            Notifications
          </h1>
          <p className="mt-2 text-sm leading-6 text-ink-secondary">{description}</p>
        </div>
        {data !== undefined ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            loading={markAllMutation.isPending}
            disabled={actionPending || data.unread_count === 0}
            leadingIcon={<CheckCheck aria-hidden="true" className="size-4" />}
            onClick={() => {
              if (!actionPending) {
                setStatusMessage(null);
                markAllMutation.mutate();
              }
            }}
          >
            Mark all read
          </Button>
        ) : null}
      </header>

      <p role="status" aria-live="polite" className="min-h-5 text-sm text-ink-secondary">
        {statusMessage}
      </p>

      {actionError !== null ? (
        <Alert variant="error" title="Could not update notifications">
          {actionError}
        </Alert>
      ) : null}

      {historyQuery.isLoading ? <NotificationListSkeleton /> : null}

      {historyQuery.isError && data === undefined ? (
        <Alert variant="error" title="Could not load notifications">
          <p>{historyErrorMessage(historyQuery.error)}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 min-h-11"
            onClick={() => void historyQuery.refetch()}
          >
            Try again
          </Button>
        </Alert>
      ) : null}

      {historyQuery.isError && data !== undefined ? (
        <Alert variant="error" title="Could not refresh notifications">
          <p>{historyErrorMessage(historyQuery.error)}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 min-h-11"
            onClick={() => void historyQuery.refetch()}
          >
            Try again
          </Button>
        </Alert>
      ) : null}

      {data !== undefined ? (
        data.items.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary">
                <Bell aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-ink">
                  {page > 1 ? 'No notifications on this page.' : 'No notifications yet.'}
                </h2>
                <p className="mt-1 text-sm leading-6 text-ink-secondary">
                  {page > 1
                    ? 'Go back to an earlier page to see your notifications.'
                    : 'Updates about your account and activity will appear here.'}
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-3">
            {data.items.map((item) => (
              <NotificationCard
                key={item.id}
                item={item}
                role={role}
                actionPending={actionPending}
                markReadPending={
                  markReadMutation.isPending &&
                  markReadMutation.variables?.id === item.id &&
                  markReadMutation.variables.navigateTo === undefined
                }
                openPending={
                  markReadMutation.isPending &&
                  markReadMutation.variables?.id === item.id &&
                  markReadMutation.variables.navigateTo !== undefined
                }
                onMarkRead={() => {
                  if (!actionPending) {
                    setStatusMessage(null);
                    markReadMutation.mutate({ id: item.id });
                  }
                }}
                onOpen={(href) => {
                  if (!actionPending) {
                    setStatusMessage(null);
                    markReadMutation.mutate({ id: item.id, navigateTo: href });
                  }
                }}
              />
            ))}
          </ul>
        )
      ) : null}

      {showPagination && pagination !== undefined ? (
        <nav
          aria-label="Notification pages"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-sm text-ink-secondary tabular-nums">
            Page {pagination.page} of {Math.max(1, pagination.total_pages)}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={page <= 1 || historyQuery.isFetching}
              onClick={() => {
                setStatusMessage(null);
                setPage((current) => Math.max(1, current - 1));
              }}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={page >= pagination.total_pages || historyQuery.isFetching}
              onClick={() => {
                setStatusMessage(null);
                setPage((current) => current + 1);
              }}
            >
              Next
            </Button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
