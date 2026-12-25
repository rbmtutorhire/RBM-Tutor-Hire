'use client';

import { X } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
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
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="inset-x-0 bottom-0 left-0 top-auto h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-none rounded-t-card border-x-0 border-b-0 p-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-4xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card sm:border sm:p-0"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg font-semibold text-ink">{title}</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-ink-secondary">
              Preview only. The file is not downloaded.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close preview"
            className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-subtle hover:text-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </DialogClose>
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
              className="mx-auto max-h-[65dvh] w-auto max-w-full rounded-control bg-surface object-contain shadow-sm"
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

        <div className="flex shrink-0 justify-end border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
