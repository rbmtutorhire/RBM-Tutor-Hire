'use client';

import type {
  WhatsappConversation,
  WhatsappConversationFilter,
  WhatsappConversationListQuery,
  WhatsappConversationThreadResponse,
  WhatsappInboxMessage,
} from '@rbm/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CornerUpLeft,
  ExternalLink,
  Inbox,
  Lock,
  MapPin,
  MessageSquare,
  PanelRight,
  Phone,
  RotateCw,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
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
import { ContactSheet } from '@/components/whatsapp/contact-sheet';
import { InboxComposer } from '@/components/whatsapp/inbox-composer';
import { InboxContactPanel } from '@/components/whatsapp/inbox-contact-panel';
import { InboxNotes } from '@/components/whatsapp/inbox-notes';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { useWhatsappInboxEventStatus } from '@/components/whatsapp/whatsapp-inbox-events';
import { ApiError, api } from '@/lib/api-client';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';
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

type WindowUrgency = 'closed' | 'soon' | 'open';

function windowUrgency(expiresAt: string | null, now: number): WindowUrgency {
  if (expiresAt === null) {
    return 'closed';
  }

  const remaining = new Date(expiresAt).getTime() - now;

  if (remaining <= 0) {
    return 'closed';
  }

  if (remaining <= 2 * 3_600_000) {
    return 'soon';
  }

  return 'open';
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
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold',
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
        'block min-h-11 w-full border-b border-line text-left transition-colors',
        'hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus',
        selected ? 'bg-wa-header' : 'bg-surface',
      )}
      onClick={onSelect}
    >
      <span className="flex min-h-12 flex-col gap-1 px-3 py-2">
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[#dfe5e7] text-[10px] font-semibold uppercase text-[#3b4a54]">
              {name.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-ink">{name}</span>
              <span className="block truncate text-[11px] text-ink-secondary">
                {conversation.phone_e164}
              </span>
            </span>
          </span>
          <span className="shrink-0 text-[10px] text-ink-secondary">
            {timestamp === null ? '' : relativeTime(timestamp)}
          </span>
        </span>
        <span className="line-clamp-2 min-h-6 text-[11px] text-ink-secondary">
          {conversation.last_message_preview ?? 'No messages yet'}
        </span>
        <span className="flex flex-wrap items-center gap-1">
          <WindowChip conversation={conversation} />
          {conversation.is_suppressed ? (
            <span className="inline-flex rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
              Suppressed
            </span>
          ) : null}
          {conversation.unread_count > 0 ? (
            <span className="ml-auto inline-flex min-w-4 items-center justify-center rounded-full bg-wa-accent px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white">
              {conversation.unread_count}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function MessageStatus({
  status,
  errorMessage,
}: {
  status: WhatsappInboxMessage['status'];
  errorMessage: string | null;
}) {
  if (status === null) {
    return null;
  }

  if (status === 'failed') {
    return (
      <span
        title={errorMessage ?? 'Failed'}
        tabIndex={0}
        aria-label={errorMessage === null ? 'Failed' : `Failed: ${errorMessage}`}
        className="inline-flex rounded-sm text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <AlertTriangle aria-hidden="true" className="size-3.5" />
      </span>
    );
  }

  if (status === 'sent') {
    return (
      <span title="Sent" className="inline-flex text-wa-muted">
        <Check aria-hidden="true" className="size-3.5" />
        <span className="sr-only">Sent</span>
      </span>
    );
  }

  return (
    <span
      title={status === 'read' ? 'Read' : 'Delivered'}
      className={cn('inline-flex', status === 'read' ? 'text-wa-tick-read' : 'text-wa-muted')}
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
        queryKey: whatsappQueryKey('conversation', conversationId),
      });

      if (result.download_status === 'stored') {
        success('Media downloaded');
        return;
      }

      notifyError('Download failed', 'Meta did not return this media file. Try again later.');
    },
    onError: (error: unknown) => {
      void queryClient.invalidateQueries({
        queryKey: whatsappQueryKey('conversation', conversationId),
      });
      notifyError(
        'Could not retry download',
        error instanceof ApiError ? error.message : 'Try again.',
      );
    },
  });

  return (
    <Button
      className="mt-1 min-h-11 text-[10px]"
      leadingIcon={<RotateCw aria-hidden="true" className="size-3.5" />}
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

    if (coordinates.length === 2 && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      return (
        <a
          className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-wa-action underline"
          href={`https://www.google.com/maps?q=${latitude},${longitude}`}
          rel="noreferrer"
          target="_blank"
        >
          <MapPin aria-hidden="true" className="size-3.5" />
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
        <p className="break-words text-[10px]">{detail}</p>
        {localUrl === null ? null : isImage ? (
          <a className="mt-2 block" href={localUrl} rel="noreferrer" target="_blank">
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
          <audio
            aria-label={`${label} attachment`}
            className="mt-2 w-full"
            controls
            src={localUrl}
          />
        ) : message.kind === 'video' ? (
          <video className="mt-2 max-h-72 w-full rounded" controls src={localUrl} />
        ) : (
          <a
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-wa-action underline"
            href={localUrl}
            rel="noreferrer"
            target="_blank"
          >
            Open {label.toLowerCase()}
          </a>
        )}
        {status === 'failed' ? (
          <div className="space-y-1">
            <p className="text-[10px] font-semibold text-danger">Download failed</p>
            <MediaRetryButton conversationId={conversationId} messageId={message.message_id} />
          </div>
        ) : status === 'expired' ? (
          <p className="text-[10px] font-semibold text-wa-muted">Media expired</p>
        ) : status === 'pending' ? (
          <p className="text-[10px] font-semibold text-wa-muted">Downloading</p>
        ) : null}
        {message.body === null ? null : (
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        )}
      </div>
    );
  }

  if (message.kind === 'unsupported') {
    return <p className="text-[10px] italic text-wa-muted">Unsupported message</p>;
  }

  return (
    <p className="whitespace-pre-wrap break-words">
      {message.body === null || message.body.length === 0 ? 'No content' : message.body}
    </p>
  );
}

function inboxButtonIcon(type: WhatsappInboxMessage['buttons'][number]['type']) {
  switch (type) {
    case 'QUICK_REPLY':
      return CornerUpLeft;
    case 'URL':
      return ExternalLink;
    case 'PHONE_NUMBER':
      return Phone;
    case 'COPY_CODE':
      return Copy;
  }
}

function inboxButtonLabel(button: WhatsappInboxMessage['buttons'][number]): string {
  return button.type === 'COPY_CODE' ? 'Copy code' : button.text;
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
          'relative max-w-[min(88%,34rem)] rounded-[7.5px] px-1.5 pb-1 pt-1 text-xs leading-[17px] text-wa-ink shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]',
          'after:absolute after:top-[2px] after:size-2 after:rotate-45 after:rounded-[1px]',
          outbound
            ? 'rounded-tr-none bg-bubble-outbound after:-right-1 after:bg-bubble-outbound'
            : 'rounded-tl-none bg-surface after:-left-1 after:bg-surface',
        )}
      >
        {messageContent(message, conversationId)}
        {message.buttons.length === 0 ? null : (
          <ul
            aria-label="Template buttons"
            className="mt-1.5 space-y-1 border-t border-black/10 pt-1.5"
          >
            {message.buttons.map((button, index) => {
              const Icon = inboxButtonIcon(button.type);
              const label = inboxButtonLabel(button);
              const href =
                button.type === 'URL' &&
                /^https?:\/\//i.test(button.url) &&
                !button.url.includes('{{')
                  ? button.url
                  : null;

              return (
                <li
                  key={`${button.type}-${index}`}
                  className="overflow-hidden rounded-lg border border-black/10 bg-surface font-semibold text-wa-action shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]"
                >
                  {href === null ? (
                    <span className="flex min-h-11 items-center justify-center gap-1.5 px-2.5 py-1 text-center text-xs">
                      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                      <span className="whitespace-pre-wrap break-words">{label}</span>
                    </span>
                  ) : (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${label}: ${href}`}
                      title={href}
                      className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-center text-xs hover:bg-[#f5f6f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                    >
                      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                      <span className="whitespace-pre-wrap break-words">{label}</span>
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] leading-[13px] text-wa-muted">
          <time
            dateTime={message.sent_at}
            title={fullDateFormatter.format(new Date(message.sent_at))}
          >
            {timeFormatter.format(new Date(message.sent_at))}
          </time>
          {outbound ? (
            <MessageStatus status={message.status} errorMessage={message.error_message} />
          ) : null}
        </div>
        {outbound && message.status === 'failed' && message.error_message !== null ? (
          <p className="mt-0.5 text-[10px] font-semibold leading-[13px] text-danger">
            {message.error_message}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ThreadHeader({
  conversation,
  expiresAt,
  now,
  onBack,
  onOpenContact,
  onToggleState,
  statePending,
}: {
  conversation: WhatsappConversation;
  expiresAt: string | null;
  now: number;
  onBack: () => void;
  onOpenContact: () => void;
  onToggleState: () => void;
  statePending: boolean;
}) {
  const name = conversationName(conversation);
  const countdown = windowCountdown(expiresAt, now);
  const urgency = windowUrgency(expiresAt, now);
  const backRef = useRef<HTMLButtonElement>(null);
  const { success } = useSnackbar();

  useEffect(() => {
    if (window.matchMedia('(max-width: 1023px)').matches) {
      backRef.current?.focus();
    }
  }, []);

  async function copyPhone(): Promise<void> {
    try {
      await copyText(conversation.phone_e164);
      success('Phone copied');
    } catch {
      success('Could not copy the phone number');
    }
  }

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-black/10 bg-wa-header px-2.5 py-1.5">
      <Button
        ref={backRef}
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 min-w-7 lg:hidden"
        aria-label="Back to conversations"
        onClick={onBack}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
      </Button>
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#dfe5e7] text-[10px] font-semibold uppercase text-[#3b4a54]">
        {name.slice(0, 1)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate text-xs font-semibold text-wa-ink">{name}</h2>
          {conversation.is_suppressed ? (
            <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning">
              Suppressed
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-wa-muted">
          <span>{conversation.phone_e164}</span>
          <button
            type="button"
            className="inline-flex min-h-11 min-w-7 items-center justify-center rounded-full text-wa-muted hover:bg-black/5 hover:text-wa-ink lg:min-h-6 lg:min-w-6"
            aria-label="Copy phone number"
            onClick={() => void copyPhone()}
          >
            <Copy aria-hidden="true" className="size-3" />
          </button>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
              urgency === 'closed'
                ? 'bg-danger-soft text-danger'
                : urgency === 'soon'
                  ? 'bg-warning-soft text-warning'
                  : 'bg-success-soft text-success',
            )}
          >
            {urgency === 'closed' ? (
              <Lock aria-hidden="true" className="size-3" />
            ) : (
              <Clock aria-hidden="true" className="size-3" />
            )}
            {countdown === null ? 'Window closed' : `${countdown} left`}
          </span>
          <span className="sr-only" aria-live="polite">
            {urgency === 'closed'
              ? 'Service window closed.'
              : urgency === 'soon'
                ? 'Service window closes in under 2 hours.'
                : ''}
          </span>
        </div>
      </div>
      <div className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 text-[11px] xl:hidden"
          aria-label="Open contact details"
          leadingIcon={<PanelRight aria-hidden="true" className="size-3.5" />}
          onClick={onOpenContact}
        >
          Contact
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 text-[11px]"
          aria-label={conversation.is_open ? 'Close thread' : 'Reopen thread'}
          loading={statePending}
          onClick={onToggleState}
        >
          {conversation.is_open ? 'Close thread' : 'Reopen thread'}
        </Button>
      </div>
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
  const eventsStatus = useWhatsappInboxEventStatus();
  const threadPollingMs = eventsStatus === 'connected' ? 60_000 : 10_000;
  const { error: notifyError } = useSnackbar();
  const [tab, setTab] = useState<'messages' | 'notes'>('messages');
  const [contactPanelOpen, setContactPanelOpen] = useState(false);
  const [manageContactOpen, setManageContactOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);
  const scrollAnchor = useRef<{ height: number; count: number } | null>(null);
  const announcedInbound = useRef<{ conversationId: string; messageId: string } | null>(null);
  const lastReadKey = useRef<string | null>(null);
  const messagesTabRef = useRef<HTMLButtonElement>(null);
  const notesTabRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTab('messages');
    setContactPanelOpen(false);
    setManageContactOpen(false);
    setAnnouncement('');
    announcedInbound.current = null;
    scrollAnchor.current = null;
    lastReadKey.current = null;
  }, [conversationId]);

  const closeContactPanel = useCallback(() => setContactPanelOpen(false), []);
  const openManageContact = useCallback(() => {
    setContactPanelOpen(false);
    setManageContactOpen(true);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => window.clearInterval(interval);
  }, []);

  const threadQuery = useInfiniteQuery({
    queryKey: whatsappQueryKey('conversation', conversationId),
    queryFn: ({ pageParam }) =>
      api.admin.whatsapp.conversations.get(conversationId, pageParam ?? undefined),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.has_more ? (lastPage.messages.at(-1)?.sent_at ?? null) : null,
    refetchInterval: () =>
      typeof document !== 'undefined' && document.visibilityState === 'visible'
        ? threadPollingMs
        : false,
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
      (left, right) => new Date(left.sent_at).getTime() - new Date(right.sent_at).getTime(),
    );
  }, [threadQuery.data?.pages]);
  const latestMessage = messages.at(-1);
  const latestInbound = [...messages].reverse().find((message) => message.direction === 'inbound');

  useEffect(() => {
    const node = messagesRef.current;

    if (node === null) {
      return;
    }

    node.scrollTop = node.scrollHeight;
  }, [conversationId, latestMessage?.message_id, tab]);

  useLayoutEffect(() => {
    const node = messagesRef.current;
    const anchor = scrollAnchor.current;

    if (node === null || anchor === null || messages.length <= anchor.count) {
      return;
    }

    scrollAnchor.current = null;
    node.scrollTop += node.scrollHeight - anchor.height;
  }, [messages.length]);

  useEffect(() => {
    const messageId = latestInbound?.message_id;

    if (messageId === undefined) {
      return;
    }

    const previous = announcedInbound.current;

    if (previous === null || previous.conversationId !== conversationId) {
      announcedInbound.current = { conversationId, messageId };
      return;
    }

    if (previous.messageId === messageId) {
      return;
    }

    announcedInbound.current = { conversationId, messageId };
    setAnnouncement(
      latestInbound?.body === null ||
        latestInbound?.body === undefined ||
        latestInbound.body.length === 0
        ? 'New message received.'
        : `New message: ${latestInbound.body}`,
    );
  }, [conversationId, latestInbound?.body, latestInbound?.message_id]);

  async function loadOlderMessages(): Promise<void> {
    const node = messagesRef.current;

    if (node !== null) {
      scrollAnchor.current = { height: node.scrollHeight, count: messages.length };
    }

    try {
      await threadQuery.fetchNextPage();
    } catch {
      scrollAnchor.current = null;
    }
  }

  const readMutation = useMutation({
    mutationFn: () => api.admin.whatsapp.conversations.markRead(conversationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] });
      void queryClient.invalidateQueries({
        queryKey: whatsappQueryKey('conversation', conversationId),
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
        (
          current:
            { pages: WhatsappConversationThreadResponse[]; pageParams: unknown[] } | undefined,
        ) =>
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
      <div className="flex min-h-0 flex-1" aria-busy="true" aria-label="Loading conversation">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="h-20 animate-pulse border-b border-line bg-subtle/60" />
          <div className="flex-1 space-y-2 p-3">
            <div className="h-14 w-2/3 animate-pulse rounded-card bg-subtle" />
            <div className="ml-auto h-14 w-1/2 animate-pulse rounded-card bg-subtle" />
            <div className="h-20 w-3/4 animate-pulse rounded-card bg-subtle" />
          </div>
        </div>
        <div
          className="hidden xl:block xl:w-[320px] xl:shrink-0 xl:border-l xl:border-line"
          aria-hidden="true"
        />
      </div>
    );
  }

  if (threadQuery.isError || thread === undefined) {
    const notFound =
      threadQuery.error instanceof ApiError && threadQuery.error.code === 'CONVERSATION_NOT_FOUND';

    return (
      <div className="flex min-h-0 flex-1">
        <div className="flex flex-1 flex-col gap-3 p-6">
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
        <div
          className="hidden xl:block xl:w-[320px] xl:shrink-0 xl:border-l xl:border-line"
          aria-hidden="true"
        />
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

  function showNotes(): void {
    setContactPanelOpen(false);
    selectTab('notes');
  }

  return (
    <>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ThreadHeader
            conversation={conversation}
            expiresAt={thread.window.expires_at}
            now={now}
            onBack={onBack}
            onOpenContact={() => setContactPanelOpen(true)}
            onToggleState={() => stateMutation.mutate(!conversation.is_open)}
            statePending={stateMutation.isPending}
          />

          <div className="shrink-0 border-b border-black/10 bg-wa-header px-2">
            <div
              role="tablist"
              aria-label="Conversation views"
              className="flex gap-0.5"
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
                  'inline-flex min-h-11 items-center gap-1 border-b-2 px-2 text-[10px] font-semibold',
                  tab === 'messages'
                    ? 'border-wa-accent text-wa-accent-hover'
                    : 'border-transparent text-wa-muted hover:text-wa-ink',
                )}
                onClick={() => selectTab('messages')}
              >
                <MessageSquare aria-hidden="true" className="size-3.5" />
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
                  'inline-flex min-h-11 items-center gap-1 border-b-2 px-2 text-[10px] font-semibold',
                  tab === 'notes'
                    ? 'border-wa-accent text-wa-accent-hover'
                    : 'border-transparent text-wa-muted hover:text-wa-ink',
                )}
                onClick={() => selectTab('notes')}
              >
                <StickyNote aria-hidden="true" className="size-3.5" />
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
            {announcement}
          </div>

          {tab === 'messages' ? (
            <div
              ref={messagesRef}
              role="tabpanel"
              id="inbox-messages-panel"
              aria-labelledby="inbox-messages-tab"
              tabIndex={0}
              className="wa-chat-background min-h-0 flex-1 overflow-y-auto px-2 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:px-3"
            >
              {threadQuery.hasNextPage ? (
                <div className="mb-2 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    loading={threadQuery.isFetchingNextPage}
                    onClick={() => void loadOlderMessages()}
                  >
                    Load older messages
                  </Button>
                </div>
              ) : null}

              {messages.length === 0 ? (
                <div className="flex h-full min-h-40 flex-col items-center justify-center gap-1.5 text-[11px] text-wa-muted">
                  <MessageSquare aria-hidden="true" className="size-6" />
                  <p>No messages in this conversation.</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const showDate =
                      previous === undefined ||
                      istDateKey(previous.sent_at) !== istDateKey(message.sent_at);

                    return (
                      <div key={message.message_id} className="space-y-1.5">
                        {showDate ? (
                          <div className="flex justify-center py-1">
                            <span className="rounded-[7.5px] bg-white/85 px-2 py-0.5 text-[10px] font-medium text-wa-muted shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] backdrop-blur-sm">
                              {dateChipFormatter.format(new Date(message.sent_at))}
                            </span>
                          </div>
                        ) : null}
                        <MessageBubble conversationId={conversationId} message={message} />
                      </div>
                    );
                  })}
                  <div />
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
        </div>

        <InboxContactPanel
          conversation={conversation}
          notes={thread.notes}
          windowOpen={isWindowOpen(thread.window.expires_at)}
          onManage={openManageContact}
          onViewNotes={showNotes}
          className="hidden xl:flex"
        />
      </div>

      {contactPanelOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-ink/60 xl:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeContactPanel();
            }
          }}
        >
          <InboxContactPanel
            conversation={conversation}
            notes={thread.notes}
            windowOpen={isWindowOpen(thread.window.expires_at)}
            onManage={openManageContact}
            onViewNotes={showNotes}
            onClose={closeContactPanel}
            className="h-[100dvh] max-w-sm"
          />
        </div>
      ) : null}

      {manageContactOpen ? (
        <ContactSheet
          contactId={conversation.contact_id}
          onClose={() => setManageContactOpen(false)}
        />
      ) : null}
    </>
  );
}

function InboxContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { selectedAudience } = useWhatsappAccount();
  const threadId = params.get('thread');
  const eventsStatus = useWhatsappInboxEventStatus();
  const conversationsPollingMs = eventsStatus === 'connected' ? 60_000 : 10_000;
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<WhatsappConversationFilter>('all');
  const [scope, setScope] = useState<'audience' | 'all' | 'unassigned'>('audience');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearchTerm(search.trim());
      setPage(1);
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    if (threadId === null || !window.matchMedia('(max-width: 1023px)').matches) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [threadId]);

  const query: WhatsappConversationListQuery = {
    filter,
    page,
    limit: 20,
    ...(searchTerm === '' ? {} : { q: searchTerm }),
    ...(scope === 'all'
      ? { inbox_scope: 'all' as const }
      : scope === 'unassigned'
        ? { inbox_scope: 'unassigned' as const }
        : {}),
  };

  const conversationsQuery = useQuery({
    queryKey: whatsappQueryKey('conversations', query),
    queryFn: () => api.admin.whatsapp.conversations.list(query),
    placeholderData: (previous) => previous,
    refetchInterval: () =>
      typeof document !== 'undefined' && document.visibilityState === 'visible'
        ? conversationsPollingMs
        : false,
    refetchIntervalInBackground: false,
  });

  const items = conversationsQuery.data?.items ?? [];
  const pagination = conversationsQuery.data?.pagination;
  const unreadTotal = conversationsQuery.data?.unread_total ?? 0;
  const openWindowTotal = conversationsQuery.data?.open_window_total ?? 0;

  function selectThread(id: string): void {
    const next = new URLSearchParams(params.toString());
    next.set('thread', id);
    router.push(`/admin/whatsapp/inbox?${next.toString()}`, { scroll: false });
  }

  function closeThread(): void {
    const next = new URLSearchParams(params.toString());
    next.delete('thread');
    const queryString = next.toString();
    router.push(
      queryString === '' ? '/admin/whatsapp/inbox' : `/admin/whatsapp/inbox?${queryString}`,
      { scroll: false },
    );
  }

  function setInboxScope(next: 'audience' | 'all' | 'unassigned'): void {
    setScope(next);
    setPage(1);
    if (threadId !== null) {
      closeThread();
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-ink">Inbox</h1>
          <p className="text-xs text-ink-secondary">
            Read customer replies, track the service window and keep threads organised.
          </p>
        </div>
        <p className="text-xs text-ink-secondary">
          <span className="font-semibold tabular-nums text-ink">{unreadTotal}</span> unread ·{' '}
          <span className="font-semibold tabular-nums text-ink">{openWindowTotal}</span> window open
        </p>
      </header>

      <div
        role="group"
        aria-label="Inbox audience scope"
        className="flex gap-1 overflow-x-auto rounded-card border border-line bg-surface p-1"
      >
        {(
          [
            { value: 'audience' as const, label: selectedAudience?.name ?? 'Selected audience' },
            { value: 'all' as const, label: 'All audiences' },
            { value: 'unassigned' as const, label: 'Unassigned' },
          ]
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={scope === option.value}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center justify-center rounded-control px-3 text-sm font-semibold',
              scope === option.value
                ? 'bg-primary-soft text-primary'
                : 'text-ink-secondary hover:bg-subtle hover:text-ink',
            )}
            onClick={() => setInboxScope(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="h-[calc(100dvh-20rem)] min-h-[26rem] overflow-hidden rounded-card border border-line bg-surface shadow-card lg:h-[calc(100dvh-15rem)] lg:min-h-[36rem]">
        <div className="h-full min-h-0 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside
            aria-label="Conversations"
            className="flex h-full min-h-0 flex-col border-line lg:border-r"
          >
            <div className="shrink-0 space-y-1.5 border-b border-line p-2.5">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
                />
                <Input
                  aria-label="Search conversations"
                  className="h-11 pl-9 pr-12 text-xs"
                  placeholder="Search name or phone"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {search === '' ? null : (
                  <button
                    type="button"
                    aria-label="Clear search"
                    className="absolute right-0.5 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
                    onClick={() => {
                      setSearch('');
                      setPage(1);
                    }}
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="relative">
                <div
                  role="group"
                  aria-label="Conversation filters"
                  className="flex gap-1.5 overflow-x-auto pb-1 pr-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:overflow-visible lg:pb-0 lg:pr-0"
                >
                  {filters.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={filter === option.value}
                      className={cn(
                        'inline-flex min-h-11 shrink-0 items-center rounded-full border px-2.5 text-[10px] font-semibold',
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
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-surface to-transparent lg:hidden"
                />
              </div>
            </div>

            {conversationsQuery.isPlaceholderData ? (
              <div className="flex items-center justify-center gap-2 border-b border-line px-3 py-1.5 text-xs text-ink-muted">
                <Spinner className="size-3" />
                Updating conversations
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {conversationsQuery.isPending ? (
                <div
                  aria-busy="true"
                  aria-label="Loading conversations"
                  className="divide-y divide-line"
                >
                  {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className="space-y-2 p-3">
                      <div className="h-4 w-2/3 animate-pulse rounded bg-subtle" />
                      <div className="h-3 w-full animate-pulse rounded bg-subtle" />
                      <div className="h-5 w-1/3 animate-pulse rounded-full bg-subtle" />
                    </div>
                  ))}
                </div>
              ) : conversationsQuery.isError ? (
                <div className="p-3">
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
                <div className="flex min-h-64 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-ink-muted">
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
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line p-2.5">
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
              'min-h-0 flex-col bg-surface lg:h-full',
              threadId === null
                ? 'hidden lg:flex'
                : 'fixed inset-0 z-40 flex h-[100dvh] lg:static lg:z-auto lg:h-full',
            )}
          >
            {threadId === null ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-xs text-ink-muted">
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
