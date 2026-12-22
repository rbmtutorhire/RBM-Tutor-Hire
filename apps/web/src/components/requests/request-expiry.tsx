'use client';

import { Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { formatCountdown, formatIstDateTime } from '@/lib/requests';
import { cn } from '@/lib/utils';

export function RequestExpiry({
  expiresAt,
  onExpired,
  className,
}: {
  expiresAt: string;
  onExpired: () => void;
  className?: string;
}) {
  const [now, setNow] = useState<number | null>(null);
  const expiredRef = useRef(false);
  const onExpiredRef = useRef(onExpired);
  const absolute = formatIstDateTime(expiresAt);

  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    expiredRef.current = false;
    const target = new Date(expiresAt).getTime();

    function tick(): void {
      const current = Date.now();
      setNow(current);

      if (!Number.isNaN(target) && current >= target && !expiredRef.current) {
        expiredRef.current = true;
        onExpiredRef.current();
      }
    }

    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary', className)}
      title={absolute !== null ? `Reply deadline: ${absolute} IST` : undefined}
    >
      <Clock aria-hidden="true" className="size-3.5 shrink-0" />
      <span>{now === null ? 'Checking reply deadline' : formatCountdown(expiresAt, now)}</span>
      {absolute !== null ? <span className="sr-only">Reply deadline {absolute} IST</span> : null}
    </span>
  );
}
