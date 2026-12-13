'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';

import { Button } from '@/components/ui/button';

export function FilterSheet({
  open,
  title,
  description = 'Apply one or more filters, then review.',
  submitLabel = 'Apply filters',
  submitVariant = 'primary',
  resetLabel = 'Reset',
  submitLoading = false,
  submitDisabled = false,
  children,
  initialFocusRef,
  onClose,
  onReset,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description?: string;
  submitLabel?: string;
  submitVariant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  resetLabel?: string;
  submitLoading?: boolean;
  submitDisabled?: boolean;
  children: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onReset: () => void;
  onSubmit: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTarget = initialFocusRef?.current ?? closeRef.current;
    const focusTimer = window.setTimeout(() => focusTarget?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || panelRef.current === null) {
        return;
      }

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (first === undefined || last === undefined) {
        return;
      }

      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [initialFocusRef, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-card border border-line bg-surface shadow-raised sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-card"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line p-5">
          <div className="space-y-1">
            <h2 id={titleId} className="text-lg font-semibold text-ink">
              {title}
            </h2>
            <p className="text-sm text-ink-secondary">{description}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close filters"
            className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          <div className="shrink-0 flex flex-col-reverse gap-3 border-t border-line p-5 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="min-h-11" onClick={onReset}>
              {resetLabel}
            </Button>
            <Button
              type="submit"
              variant={submitVariant}
              className="min-h-11"
              loading={submitLoading}
              disabled={submitDisabled}
            >
              {submitLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
