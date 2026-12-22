'use client';

import type { WhatsappNumberHealth, WhatsappSummary } from '@rbm/contracts';
import { AlertTriangle, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';

function formatCheckedAt(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
    timeZoneName: 'short',
  }).format(new Date(value));
}

function qualityStyle(rating: string | null): string {
  if (rating === 'GREEN') {
    return 'bg-success-soft text-success';
  }

  if (rating === 'YELLOW') {
    return 'bg-warning-soft text-warning';
  }

  if (rating === 'RED') {
    return 'bg-danger-soft text-danger';
  }

  return 'bg-subtle text-ink-secondary';
}

export function NumberHealthStrip({
  summary,
  health,
  syncing = false,
  syncError,
  timeZone = 'Asia/Kolkata',
  onSync,
}: {
  summary: WhatsappSummary;
  health?: WhatsappNumberHealth;
  syncing?: boolean;
  syncError?: string | null;
  timeZone?: string;
  onSync?: () => void;
}) {
  const quality = summary.quality_rating ?? 'Unknown';
  const checkedAt = health?.checked_at ?? null;

  return (
    <section
      aria-label="WhatsApp number health"
      className="rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
          <div>
            <p className="text-xs font-semibold text-ink-muted">Quality</p>
            <p className="mt-1">
              <span
                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${qualityStyle(summary.quality_rating)}`}
              >
                {quality}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-muted">Messaging limit</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {summary.messaging_limit_tier ?? 'Not reported'}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-muted">Sends today</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-ink">
              {summary.sends_today} / {summary.daily_cap}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-ink-muted">Status</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {summary.is_send_blocked ? (
                <span className="inline-flex rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">
                  Sending blocked
                </span>
              ) : (
                <span className="inline-flex rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                  Ready to send
                </span>
              )}
            </p>
          </div>
        </div>

        {onSync === undefined ? null : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0"
            loading={syncing}
            onClick={onSync}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Sync now
          </Button>
        )}
      </div>

      {summary.is_send_blocked ? (
        <p className="mt-3 flex items-start gap-2 rounded-control border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            Sending is blocked. Running campaigns are paused and new broadcasts cannot start until
            quality returns.
          </span>
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span>
          {summary.sends_today.toLocaleString('en-IN')} of{' '}
          {summary.daily_cap.toLocaleString('en-IN')} sends used today.
        </span>
        {checkedAt === null ? null : (
          <span>Last checked {formatCheckedAt(checkedAt, timeZone)}.</span>
        )}
        {summary.health_stale ? (
          <span className="font-semibold text-warning">Health data may be stale.</span>
        ) : null}
        {summary.stale ? (
          <span className="font-semibold text-warning">A running campaign may be stalled.</span>
        ) : null}
      </div>

      {syncError === undefined || syncError === null ? null : (
        <p role="alert" className="mt-3 text-sm text-danger">
          {syncError}
        </p>
      )}
    </section>
  );
}
