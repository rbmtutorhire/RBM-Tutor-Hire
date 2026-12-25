'use client';

import { X } from 'lucide-react';
import { useMemo, useRef } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  children?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  confirmDisabled?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  confirmDisabled = false,
  initialFocusRef,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const initialFocus = useMemo(() => initialFocusRef ?? cancelRef, [initialFocusRef]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onCancel();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        initialFocus={initialFocus}
        className={cn(
          'max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-card max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]',
          'sm:max-w-[480px] sm:p-6',
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4">
          <div className="space-y-1">
            <DialogTitle>{title}</DialogTitle>
            {description !== undefined ? (
              <DialogDescription>{description}</DialogDescription>
            ) : null}
          </div>
          <DialogClose
            aria-label="Close dialog"
            className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
          >
            <X aria-hidden="true" className="size-4" />
          </DialogClose>
        </div>

        {children !== undefined ? (
          <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto text-sm leading-6 text-ink-secondary">
            {children}
          </div>
        ) : null}

        <div
          className={cn(
            'flex shrink-0 flex-col-reverse gap-3 pt-6 sm:flex-row sm:justify-end',
            children === undefined && 'mt-auto',
          )}
        >
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === 'danger' ? 'danger' : 'primary'}
            className="min-h-11 w-full sm:w-auto"
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
