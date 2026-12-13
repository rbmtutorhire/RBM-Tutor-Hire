'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type MouseEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

interface DocumentPreviewDialogProps {
  open: boolean;
  title: string;
  mimeType: string | null;
  previewUrl: string | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

function isImage(mimeType: string | null): boolean {
  return mimeType !== null && mimeType.startsWith('image/');
}

function isPdf(mimeType: string | null): boolean {
  return mimeType === 'application/pdf';
}

export function DocumentPreviewDialog({
  open,
  title,
  mimeType,
  previewUrl,
  loading,
  error,
  onClose,
}: DocumentPreviewDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      return;
    }

    previouslyFocused.current = document.activeElement;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const root = dialogRef.current;

      if (root === null) {
        return;
      }

      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), iframe, textarea, input, select, [tabindex]:not([tabindex="-1"])',
        ),
      );

      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (first === undefined || last === undefined) {
        return;
      }

      const active = document.activeElement;

      if (event.shiftKey && (active === first || !root.contains(active))) {
        event.preventDefault();
        last.focus();
        return;
      }

      if (!event.shiftKey && (active === last || !root.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = bodyOverflow;

      if (previouslyFocused.current instanceof HTMLElement) {
        previouslyFocused.current.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  function handleBackdrop(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-4"
      onMouseDown={handleBackdrop}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="document-preview-title"
        tabIndex={-1}
        className="flex max-h-dvh w-full flex-col rounded-t-card bg-surface shadow-xl sm:max-h-[90vh] sm:max-w-4xl sm:rounded-card"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 id="document-preview-title" className="truncate text-lg font-semibold text-ink">
              {title}
            </h2>
            <p className="text-sm text-ink-secondary">Preview only. The file is not downloaded.</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close preview"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-subtle p-4 sm:p-6">
          {loading ? (
            <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-ink-secondary">
              <Spinner /> Preparing the preview
            </div>
          ) : error !== null ? (
            <Alert variant="error" title="Could not open the preview">
              {error}
            </Alert>
          ) : previewUrl === null ? (
            <p className="text-sm text-ink-secondary">No preview is available.</p>
          ) : isImage(mimeType) ? (
            <img
              alt={`Preview of ${title}`}
              className="mx-auto max-h-[65dvh] w-auto max-w-full rounded-control bg-surface object-contain"
              src={previewUrl}
            />
          ) : isPdf(mimeType) ? (
            <iframe
              title={`Preview of ${title}`}
              src={previewUrl}
              className="h-[65dvh] w-full rounded-control border border-line bg-surface"
            />
          ) : (
            <p className="text-sm text-ink-secondary">
              This file type cannot be shown inline.{' '}
              <a
                className="font-semibold text-primary underline"
                href={previewUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                Open it in a new tab
              </a>
              .
            </p>
          )}
        </div>

        <div className="flex justify-end border-t border-line px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
