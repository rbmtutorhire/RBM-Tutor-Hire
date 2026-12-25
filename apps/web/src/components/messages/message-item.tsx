'use client';

import { CheckCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatIstDateTime } from '@/lib/requests';
import { cn } from '@/lib/utils';

export function MessageItem({
  senderLabel,
  body,
  sentAt,
  incoming = false,
  seenAt = null,
  markSeenBlocked = false,
  markSeenPending = false,
  onMarkSeen,
  highlight = false,
}: {
  senderLabel?: string;
  body: string;
  sentAt: string;
  incoming?: boolean;
  seenAt?: string | null;
  markSeenBlocked?: boolean;
  markSeenPending?: boolean;
  onMarkSeen?: () => void;
  highlight?: boolean;
}) {
  const sentLabel = formatIstDateTime(sentAt);
  const seenLabel = seenAt === null ? null : formatIstDateTime(seenAt);

  return (
    <li
      className={cn(
        'rounded-card border p-3 sm:p-4',
        highlight ? 'border-primary/20 bg-primary-soft/50' : 'border-line bg-surface',
      )}
    >
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs',
          senderLabel === undefined && 'justify-end',
        )}
      >
        {senderLabel !== undefined ? (
          <span className="font-semibold text-ink">{senderLabel}</span>
        ) : null}
        <span className="text-ink-muted tabular-nums">
          {sentLabel === null ? 'Time unavailable' : `${sentLabel} IST`}
        </span>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-ink-secondary">
        {body}
      </p>
      {seenAt !== null ? (
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <CheckCheck aria-hidden="true" className="size-3.5" />
          Seen{seenLabel === null ? '' : ` · ${seenLabel} IST`}
        </p>
      ) : incoming ? (
        <div className="mt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            loading={markSeenPending}
            disabled={markSeenBlocked || markSeenPending}
            title={markSeenBlocked ? 'Blocked accounts cannot mark messages as seen.' : undefined}
            onClick={onMarkSeen}
          >
            Mark seen
          </Button>
        </div>
      ) : null}
    </li>
  );
}
