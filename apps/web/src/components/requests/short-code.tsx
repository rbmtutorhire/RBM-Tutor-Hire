'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { useSnackbar } from '@/components/ui/snackbar';
import { cn } from '@/lib/utils';

export function ShortCode({ code, className }: { code: string | null; className?: string }) {
  const snackbar = useSnackbar();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2_000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (code === null || code === '') {
    return <span className={cn('text-sm text-ink-muted', className)}>No short code yet</span>;
  }

  const displayCode = code;

  async function copyCode(): Promise<void> {
    try {
      if (navigator.clipboard === undefined) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(displayCode);
      setCopied(true);
      snackbar.success('Short code copied');
    } catch {
      snackbar.error('Could not copy short code', 'Select the code and copy it manually.');
    }
  }

  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2 rounded-control border border-line-strong bg-subtle p-1 pl-3',
        className,
      )}
    >
      <span className="min-w-0 select-all break-all font-mono text-sm font-semibold tracking-[0.18em] text-ink">
        {displayCode}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ml-auto min-h-11 shrink-0"
        aria-label={`Copy short code ${displayCode}`}
        leadingIcon={
          copied ? (
            <Check aria-hidden="true" className="size-4" />
          ) : (
            <Copy aria-hidden="true" className="size-4" />
          )
        }
        onClick={() => void copyCode()}
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}
