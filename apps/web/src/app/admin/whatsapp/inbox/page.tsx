'use client';

import type {
  WhatsappConversation,
  WhatsappConversationFilter,
  WhatsappConversationListQuery,
  WhatsappConversationThreadResponse,
  WhatsappInboxMessage,
} from '@rbm/contracts';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Inbox,
  MapPin,
  MessageSquare,
  RotateCw,
  Search,
  StickyNote,
} from 'lucide-react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useSnackbar } from '@/components/ui/snackbar';
import { InboxComposer } from '@/components/whatsapp/inbox-composer';
import { InboxNotes } from '@/components/whatsapp/inbox-notes';
import { ApiError, api } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const relativeFormatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const dateChipFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const fullDateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

const filters: Array<{ value: WhatsappConversationFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'unread', label: 'Unread' },
  { value: 'window_open', label: 'Window open' },
  { value: 'window_closed', label: 'Window closed' },
];

function relativeTime(value: string): string {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const absolute = Math.abs(seconds);

  if (absolute < 60) {
    return 'just now';
  }

  if (absolute < 3_600) {
    return relativeFormatter.format(Math.round(seconds / 60), 'minute');
  }

  if (absolute < 86_400) {
    return relativeFormatter.format(Math.round(seconds / 3_600), 'hour');
  }

  if (absolute < 604_800) {
    return relativeFormatter.format(Math.round(seconds / 86_400), 'day');
  }

  return dateChipFormatter.format(new Date(value));
}

function istDateKey(value: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

function isWindowOpen(expiresAt: string | null): boolean {
  return expiresAt !== null && new Date(expiresAt).getTime() > Date.now();
}

function windowCountdown(expiresAt: string | null, now: number): string | null {
  if (expiresAt === null) {
    return null;
  }

  const remaining = new Date(expiresAt).getTime() - now;

  if (remaining <= 0) {
    return null;
  }

  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);

  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard !== undefined) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

function conversationName(conversation: WhatsappConversation): string {
  return conversation.full_name?.trim() || conversation.phone_e164;
}

function WindowChip({ conversation }: { conversation: WhatsappConversation }) {
  const open = isWindowOpen(conversation.window_expires_at);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        open ? 'bg-success-soft text-success' : 'bg-subtle text-ink-secondary',
      )}
    >
      <Clock aria-hidden="true" className="size-3" />
      {open ? 'Window open' : 'Window closed'}
    </span>
  );
}

function ConversationRow({
  conversation,
  selected,
  onSelect,
}: {
  conversation: WhatsappConversation;
  selected: boolean;
  onSelect: () => void;
}) {
  const name = conversationName(conversation);
  const timestamp = conversation.last_activity_at;
  const windowOpen = isWindowOpen(conversation.window_expires_at);

  return (
    <button
      type="button"
      aria-current={selected ? 'true' : undefined}
      aria-label={`Open conversation with ${name}. ${conversation.unread_count} unread. Window ${windowOpen ? 'open' : 'closed'}.`}
      className={cn(
        'block w-full border-b border-line text-left transition-colors',
        'hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus',
        selected ? 'bg-primary-soft/60' : 'bg-surface',
      )}
      onClick={onSelect}
    >
      <span className="flex min-h-20 flex-col gap-1.5 px-4 py-3">
        <span className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold uppercase text-primary">
              {name.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-ink">{name}</span>
              <span className="block truncate text-xs text-ink-secondary">
                {conversation.phone_e164}
              </span>
            </span>
          </span>
          <span className="shrink-0 text-[11px] text-ink-secondary">
            {timestamp === null ? '' : relativeTime(timestamp)}
          </span>
        </span>
        <span className="line-clamp-2 min-h-8 text-sm text-ink-secondary">
          {conversation.last_message_preview ?? 'No messages yet'}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          <WindowChip conversation={conversation} />
          {conversation.is_suppressed ? (
            <span className="inline-flex rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">
              Suppressed
            </span>
          ) : null}
          {conversation.unread_count > 0 ? (
            <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-accent-contrast">
              {conversation.unread_count}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function MessageStatus({ status }: { status: WhatsappInboxMessage['status'] }) {
  if (status === null) {
    return null;
  }

  if (status === 'failed') {
    return (
      <span title="Failed" className="inline-flex text-danger">
        <AlertTriangle aria-hidden="true" className="size-3.5" />
        <span className="sr-only">Failed</span>
      </span>
    );
  }

  if (status === 'sent') {
    return (
      <span title="Sent" className="inline-flex text-ink-muted">
        <Check aria-hidden="true" className="size-3.5" />
        <span className="sr-only">Sent</span>
      </span>
    );
  }

  return (
    <span
      title={status === 'read' ? 'Read' : 'Delivered'}
      className={cn('inline-flex', status === 'read' ? 'text-primary' : 'text-ink-muted')}
    >
      <CheckCheck aria-hidden="true" className="size-3.5" />
      <span className="sr-only">{status === 'read' ? 'Read' : 'Delivered'}</span>
    </span>
  );
}

function MediaRetryButton({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: string;
}) {
  const queryClient = useQueryClient();
  const { success, error: notifyError } = useSnackbar();
  const retry = useMutation({
    mutationFn: () => api.admin.whatsapp.conversations.retryMedia(conversationId, messageId),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
      });

      if (result.download_status === 'stored') {
        success('Media downloaded');
        return;
      }

      notifyError('Download failed', 'Meta did not return this media file. Try again later.');
    },
    onError: (error: unknown) => {
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
      });
      notifyError(
        'Could not retry download',
        error instanceof ApiError ? error.message : 'Try again.',
      );
    },
  });

  return (
    <Button
      className="mt-1 min-h-11"
      leadingIcon={<RotateCw aria-hidden="true" className="size-4" />}
      loading={retry.isPending}
      onClick={() => retry.mutate()}
      size="sm"
      type="button"
      variant="outline"
    >
      Retry download
    </Button>
  );
}

function messageContent(message: WhatsappInboxMessage, conversationId: string) {
  if (message.kind === 'location' && message.body !== null) {
    const coordinates = message.body.split(',');
    const latitude = Number(coordinates[0]);
    const longitude = Number(coordinates[1]);

    if (
      coordinates.length === 2 &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude)
    ) {
      return (
        <a
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline"
          href={`https://www.google.com/maps?q=${latitude},${longitude}`}
          rel="noreferrer"
          target="_blank"
        >
          <MapPin aria-hidden="true" className="size-4" />
          {message.body}
        </a>
      );
    }
  }

  if (message.media !== null) {
    const label =
      message.kind === 'image'
        ? 'Photo'
        : message.kind === 'document'
          ? 'Document'
          : message.kind === 'audio'
            ? 'Audio'
            : message.kind === 'video'
              ? 'Video'
              : message.kind === 'sticker'
                ? 'Sticker'
                : 'Media';
    const detail = message.media.file_name ?? message.media.mime_type ?? label;
    const status = message.media.download_status;
    const localUrl = message.media.local_url;
    const isImage = message.kind === 'image' || message.kind === 'sticker';

    return (
      <div className="space-y-1">
        <p className="font-semibold">{label}</p>
        <p className="break-words text-sm">{detail}</p>
        {localUrl === null ? null : isImage ? (
          <a
            className="mt-2 block"
            href={localUrl}
            rel="noreferrer"
            target="_blank"
          >
            <Image
              alt={`${label} attachment`}
              className="h-auto max-h-72 w-auto max-w-full rounded"
              height={480}
              src={localUrl}
              unoptimized
              width={640}
            />
          </a>
        ) : message.kind === 'audio' ? (
          <audio aria-label={`${label} attachment`} className="mt-2 w-full" controls src={localUrl} />
        ) : message.kind === 'video' ? (
          <video className="mt-2 max-h-72 w-full rounded" controls src={localUrl} />
        ) : (
          <a
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline"
            href={localUrl}
            rel="noreferrer"
            target="_blank"
          >
            Open {label.toLowerCase()}
          </a>
        )}
        {status === 'failed' ? (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-danger">Download failed</p>
            <MediaRetryButton conversationId={conversationId} messageId={message.message_id} />
          </div>
        ) : status === 'expired' ? (
          <p className="text-xs font-semibold text-ink-muted">Media expired</p>
        ) : status === 'pending' ? (
          <p className="text-xs font-semibold text-ink-muted">Downloading</p>
        ) : null}
        {message.body === null ? null : (
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        )}
      </div>
    );
  }

  if (message.kind === 'unsupported') {
    return <p className="text-sm italic text-ink-muted">Unsupported message</p>;
  }

  return (
    <p className="whitespace-pre-wrap break-words">
      {message.body === null || message.body.length === 0 ? 'No content' : message.body}
    </p>
  );
}

function MessageBubble({
  conversationId,
  message,
}: {
  conversationId: string;
  message: WhatsappInboxMessage;
}) {
  const outbound = message.direction === 'outbound';

  return (
    <div className={cn('flex', outbound ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[min(86%,34rem)] rounded-card px-3 py-2 text-sm shadow-sm',
          outbound ? 'bg-success-soft text-ink' : 'bg-subtle text-ink',
        )}
      >
        {messageContent(message, conversationId)}
        <div
          className={cn(
            'mt-1.5 flex items-center gap-1 text-[11px] text-ink-secondary',
            outbound ? 'justify-end' : 'justify-start',
          )}
        >
          <time dateTime={message.sent_at} title={fullDateFormatter.format(new Date(message.sent_at))}>
            {timeFormatter.format(new Date(message.sent_at))}
          </time>
          {outbound ? <MessageStatus status={message.status} /> : null}
        </div>
      </div>
    </div>
  );
}

function ThreadHeader({
  conversation,
  expiresAt,
  now,
  onBack,
  onToggleState,
  statePending,
}: {
  conversation: WhatsappConversation;
  expiresAt: string | null;
  now: number;
  onBack: () => void;
  onToggleState: () => void;
  statePending: boolean;
}) {
  const name = conversationName(conversation);
  const countdown = windowCountdown(expiresAt, now);
  const { success } = useSnackbar();

  async function copyPhone(): Promise<void> {
    try {
      await copyText(conversation.phone_e164);
      success('Phone copied');
    } catch {
      success('Could not copy the phone number');
    }
  }

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 min-w-11 lg:hidden"
        aria-label="Back to conversations"
        onClick={onBack}
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
      </Button>
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-semibold uppercase text-primary">
        {name.slice(0, 1)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate text-base font-semibold text-ink">{name}</h2>
          {conversation.is_suppressed ? (
            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">
              Suppressed
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>{conversation.phone_e164}</span>
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-ink-secondary hover:bg-subtle hover:text-primary lg:min-h-7 lg:min-w-7"
            aria-label="Copy phone number"
            onClick={() => void copyPhone()}
          >
            <Copy aria-hidden="true" className="size-3.5" />
          </button>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold',
              countdown === null ? 'bg-subtle text-ink-secondary' : 'bg-success-soft text-success',
            )}
          >
            <Clock aria-hidden="true" className="size-3" />
            {countdown === null ? 'Window closed' : `${countdown} left`}
          </span>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        loading={statePending}
        onClick={onToggleState}
      >
        {conversation.is_open ? 'Close' : 'Reopen'}
      </Button>
    </header>
  );
}

function InboxThreadPanel({
  conversationId,
  onBack,
}: {
  conversationId: string;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const { error: notifyError } = useSnackbar();
  const [tab, setTab] = useState<'messages' | 'notes'>('messages');
  const [now, setNow] = useState(() => Date.now());
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastReadKey = useRef<string | null>(null);
  const messagesTabRef = useRef<HTMLButtonElement>(null);
  const notesTabRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTab('messages');
    lastReadKey.current = null;
  }, [conversationId]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => window.clearInterval(interval);
  }, []);

  const threadQuery = useInfiniteQuery({
    queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
    queryFn: ({ pageParam }) =>
      api.admin.whatsapp.conversations.get(conversationId, pageParam ?? undefined),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.has_more ? (lastPage.messages.at(-1)?.sent_at ?? null) : null,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  const thread = threadQuery.data?.pages[0];
  const messages = useMemo(() => {
    const unique = new Map<string, WhatsappInboxMessage>();

    for (const page of threadQuery.data?.pages ?? []) {
      for (const message of page.messages) {
        unique.set(message.message_id, message);
      }
    }

    return [...unique.values()].sort(
      (left, right) =>
        new Date(left.sent_at).getTime() - new Date(right.sent_at).getTime(),
    );
  }, [threadQuery.data?.pages]);
  const latestMessage = messages.at(-1);
  const latestInbound = [...messages].reverse().find((message) => message.direction === 'inbound');

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [conversationId, latestMessage?.message_id]);

  const readMutation = useMutation({
    mutationFn: () => api.admin.whatsapp.conversations.markRead(conversationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] });
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
      });
    },
    onError: () => {
      lastReadKey.current = null;
    },
  });

  const unreadCount = thread?.conversation.unread_count ?? 0;
  const readKey = unreadCount > 0 ? `${conversationId}:${unreadCount}` : null;

  useEffect(() => {
    if (readKey === null || lastReadKey.current === readKey) {
      return;
    }

    lastReadKey.current = readKey;
    readMutation.mutate();
  }, [readKey, readMutation]);

  const stateMutation = useMutation({
    mutationFn: (isOpen: boolean) =>
      api.admin.whatsapp.conversations.setState(conversationId, { is_open: isOpen }),
    onSuccess: (conversation) => {
      queryClient.setQueryData(
        ['admin', 'whatsapp', 'conversation', conversationId],
        (current: { pages: WhatsappConversationThreadResponse[]; pageParams: unknown[] } | undefined) =>
          current === undefined
            ? current
            : {
                ...current,
                pages: current.pages.map((page, index) =>
                  index === 0 ? { ...page, conversation } : page,
                ),
              },
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] });
    },
    onError: (error: unknown) => {
      notifyError(
        'Could not update the thread',
        error instanceof ApiError ? error.message : 'Try again.',
      );
    },
  });

  if (threadQuery.isPending) {
    return (
      <div className="flex flex-1 flex-col" aria-busy="true" aria-label="Loading conversation">
        <div className="h-20 animate-pulse border-b border-line bg-subtle/60" />
        <div className="flex-1 space-y-3 p-4">
          <div className="h-14 w-2/3 animate-pulse rounded-card bg-subtle" />
          <div className="ml-auto h-14 w-1/2 animate-pulse rounded-card bg-subtle" />
          <div className="h-20 w-3/4 animate-pulse rounded-card bg-subtle" />
        </div>
      </div>
    );
  }

  if (threadQuery.isError || thread === undefined) {
    const notFound =
      threadQuery.error instanceof ApiError &&
      threadQuery.error.code === 'CONVERSATION_NOT_FOUND';

    return (
      <div className="flex flex-1 flex-col gap-4 p-6">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          onClick={onBack}
          leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
        >
          Back
        </Button>
        <Alert
          variant="error"
          title={notFound ? 'Conversation not found' : 'Conversation could not be loaded'}
        >
          <p>
            {notFound
              ? 'This thread may have been removed or the link is incorrect.'
              : threadQuery.error instanceof ApiError
                ? threadQuery.error.message
                : 'Check your connection and try again.'}
          </p>
          {notFound ? null : (
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11"
              onClick={() => void threadQuery.refetch()}
            >
              Retry
            </Button>
          )}
        </Alert>
      </div>
    );
  }

  const conversation = thread.conversation;

  function selectTab(next: 'messages' | 'notes'): void {
    setTab(next);
    (next === 'messages' ? messagesTabRef : notesTabRef).current?.focus();
  }

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      selectTab(tab === 'messages' ? 'notes' : 'messages');
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      selectTab(event.key === 'Home' ? 'messages' : 'notes');
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ThreadHeader
        conversation={conversation}
        expiresAt={thread.window.expires_at}
        now={now}
        onBack={onBack}
        onToggleState={() => stateMutation.mutate(!conversation.is_open)}
        statePending={stateMutation.isPending}
      />

      <div className="border-b border-line px-3">
        <div
          role="tablist"
          aria-label="Conversation views"
          className="flex gap-1"
          onKeyDown={handleTabKeyDown}
        >
          <button
            ref={messagesTabRef}
            type="button"
            role="tab"
            id="inbox-messages-tab"
            aria-controls="inbox-messages-panel"
            aria-selected={tab === 'messages'}
            tabIndex={tab === 'messages' ? 0 : -1}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-semibold',
              tab === 'messages'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-secondary hover:text-primary',
            )}
            onClick={() => selectTab('messages')}
          >
            <MessageSquare aria-hidden="true" className="size-4" />
            Messages
          </button>
          <button
            ref={notesTabRef}
            type="button"
            role="tab"
            id="inbox-notes-tab"
            aria-controls="inbox-notes-panel"
            aria-selected={tab === 'notes'}
            tabIndex={tab === 'notes' ? 0 : -1}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-semibold',
              tab === 'notes'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-secondary hover:text-primary',
            )}
            onClick={() => selectTab('notes')}
          >
            <StickyNote aria-hidden="true" className="size-4" />
            Notes
            {thread.notes.length > 0 ? (
              <span className="rounded-full bg-subtle px-1.5 py-0.5 text-[10px] tabular-nums text-ink-secondary">
                {thread.notes.length}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      <div className="sr-only" aria-live="polite">
        {latestInbound?.body === null || latestInbound?.body === undefined
          ? ''
          : `New message: ${latestInbound.body}`}
      </div>

      {tab === 'messages' ? (
        <div
          role="tabpanel"
          id="inbox-messages-panel"
          aria-labelledby="inbox-messages-tab"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto bg-canvas/50 px-3 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:px-4"
        >
          {threadQuery.hasNextPage ? (
            <div className="mb-3 flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                loading={threadQuery.isFetchingNextPage}
                onClick={() => void threadQuery.fetchNextPage()}
              >
                Load older messages
              </Button>
            </div>
          ) : null}

          {messages.length === 0 ? (
            <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 text-sm text-ink-muted">
              <MessageSquare aria-hidden="true" className="size-6" />
              <p>No messages in this conversation.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {messages.map((message, index) => {
                const previous = messages[index - 1];
                const showDate =
                  previous === undefined || istDateKey(previous.sent_at) !== istDateKey(message.sent_at);

                return (
                  <div key={message.message_id} className="space-y-2">
                    {showDate ? (
                      <div className="flex justify-center py-2">
                        <span className="rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-ink-muted">
                          {dateChipFormatter.format(new Date(message.sent_at))}
                        </span>
                      </div>
                    ) : null}
                    <MessageBubble conversationId={conversationId} message={message} />
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      ) : (
        <div
          role="tabpanel"
          id="inbox-notes-panel"
          aria-labelledby="inbox-notes-tab"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto bg-canvas/50 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        >
          <InboxNotes conversationId={conversationId} notes={thread.notes} />
        </div>
      )}

      {tab === 'messages' ? (
        <InboxComposer
          key={conversationId}
          conversationId={conversationId}
          windowOpen={isWindowOpen(thread.window.expires_at)}
          suppressed={conversation.is_suppressed}
        />
      ) : null}

      {threadQuery.isFetching && !threadQuery.isFetchingNextPage ? (
        <div className="flex items-center justify-center gap-2 border-t border-line px-4 py-2 text-xs text-ink-muted">
          <Spinner className="size-3" />
          Checking for new messages
        </div>
      ) : null}
    </div>
  );
}

function InboxContent() {
  const router = useRouter();
  const params = useSearchParams();
  const threadId = params.get('thread');
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<WhatsappConversationFilter>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearchTerm(search.trim());
      setPage(1);
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [search]);

  const query: WhatsappConversationListQuery = {
    filter,
    page,
    limit: 20,
    ...(searchTerm === '' ? {} : { q: searchTerm }),
  };

  const conversationsQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'conversations', query],
    queryFn: () => api.admin.whatsapp.conversations.list(query),
    placeholderData: (previous) => previous,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  const items = conversationsQuery.data?.items ?? [];
  const pagination = conversationsQuery.data?.pagination;
  const unreadTotal = conversationsQuery.data?.unread_total ?? 0;
  const openWindowTotal = conversationsQuery.data?.open_window_total ?? 0;

  function selectThread(id: string): void {
    router.push(`/admin/whatsapp/inbox?thread=${encodeURIComponent(id)}`, { scroll: false });
  }

  function closeThread(): void {
    router.push('/admin/whatsapp/inbox', { scroll: false });
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-ink">Inbox</h1>
          <p className="text-sm text-ink-secondary">
            Read customer replies, track the service window and keep threads organised.
          </p>
        </div>
        <p className="text-sm text-ink-secondary">
          <span className="font-semibold tabular-nums text-ink">{unreadTotal}</span> unread ·{' '}
          <span className="font-semibold tabular-nums text-ink">{openWindowTotal}</span> window open
        </p>
      </header>

      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="lg:grid lg:min-h-[680px] lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside
            aria-label="Conversations"
            className="flex min-h-[480px] flex-col border-line lg:max-h-[calc(100dvh-13rem)] lg:border-r"
          >
            <div className="space-y-3 border-b border-line p-3">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                />
                <Input
                  aria-label="Search conversations"
                  className="pl-10"
                  placeholder="Search name or phone"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div
                role="group"
                aria-label="Conversation filters"
                className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {filters.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={filter === option.value}
                    className={cn(
                      'inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm font-semibold',
                      filter === option.value
                        ? 'border-primary bg-primary-soft text-primary'
                        : 'border-line-strong bg-surface text-ink-secondary hover:border-primary hover:text-primary',
                    )}
                    onClick={() => {
                      setFilter(option.value);
                      setPage(1);
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {conversationsQuery.isPending ? (
                <div aria-busy="true" aria-label="Loading conversations" className="divide-y divide-line">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className="space-y-3 p-4">
                      <div className="h-4 w-2/3 animate-pulse rounded bg-subtle" />
                      <div className="h-3 w-full animate-pulse rounded bg-subtle" />
                      <div className="h-5 w-1/3 animate-pulse rounded-full bg-subtle" />
                    </div>
                  ))}
                </div>
              ) : conversationsQuery.isError ? (
                <div className="p-4">
                  <Alert variant="error" title="Conversations could not be loaded">
                    <p>
                      {conversationsQuery.error instanceof ApiError
                        ? conversationsQuery.error.message
                        : 'Check your connection and try again.'}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 min-h-11"
                      onClick={() => void conversationsQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </Alert>
                </div>
              ) : items.length === 0 ? (
                <div className="flex min-h-64 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-ink-muted">
                  <Inbox aria-hidden="true" className="size-7" />
                  <p>
                    {searchTerm === '' && filter === 'all'
                      ? 'No conversations yet. Replies will appear here when customers message you.'
                      : 'No conversations match these filters.'}
                  </p>
                  {searchTerm !== '' || filter !== 'all' ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2 min-h-11"
                      onClick={() => {
                        setSearch('');
                        setFilter('all');
                        setPage(1);
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                </div>
              ) : (
                <ul aria-label="Conversation list" className="m-0 list-none p-0">
                  {items.map((conversation) => (
                    <li key={conversation.conversation_id}>
                      <ConversationRow
                        conversation={conversation}
                        selected={threadId === conversation.conversation_id}
                        onSelect={() => selectThread(conversation.conversation_id)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {pagination !== undefined && pagination.total_pages > 1 ? (
              <div className="flex items-center justify-between gap-2 border-t border-line p-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={page <= 1}
                  leadingIcon={<ChevronLeft aria-hidden="true" className="size-4" />}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs text-ink-muted">
                  Page {pagination.page} of {pagination.total_pages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={page >= pagination.total_pages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Button>
              </div>
            ) : null}
          </aside>

          <section
            aria-label="Conversation"
            className={cn(
              'min-h-0 flex-col bg-surface',
              threadId === null ? 'hidden lg:flex' : 'fixed inset-0 z-40 flex lg:static lg:z-auto',
            )}
          >
            {threadId === null ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-ink-muted">
                <MessageSquare aria-hidden="true" className="size-8" />
                <p>Select a conversation to read the thread.</p>
              </div>
            ) : (
              <InboxThreadPanel conversationId={threadId} onBack={closeThread} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function WhatsAppInboxPage() {
  return (
    <RoleGuard role="admin">
      <AppShell>
        <Suspense fallback={<InlineInboxLoader />}>
          <InboxContent />
        </Suspense>
      </AppShell>
    </RoleGuard>
  );
}

function InlineInboxLoader() {
  return (
    <div aria-busy="true" aria-label="Loading inbox" className="space-y-4">
      <div className="h-12 w-64 animate-pulse rounded bg-subtle" />
      <div className="h-[520px] animate-pulse rounded-card bg-subtle" />
    </div>
  );
}
