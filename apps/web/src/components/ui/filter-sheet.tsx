'use client';

import { X } from 'lucide-react';
import { useMemo, useRef, type ReactNode, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export function FilterSheet({
  open,
  title,
  description = 'Apply one or more filters, then review.',
  submitLabel = 'Apply filters',
  submitVariant = 'primary',
  resetLabel = 'Reset',
  submitLoading = false,
  submitDisabled = false,
  size = 'md',
  closeLabel = 'Close filters',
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
  size?: 'md' | 'wide';
  closeLabel?: string;
  children: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onReset: () => void;
  onSubmit: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const initialFocus = useMemo(() => initialFocusRef ?? closeRef, [initialFocusRef]);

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
        initialFocus={initialFocus}
        className={cn(
          'p-0 max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-card max-sm:border-x-0 max-sm:border-b-0',
          size === 'wide' ? 'sm:max-w-5xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line p-5">
          <div className="space-y-1">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
          <DialogClose
            ref={closeRef}
            aria-label={closeLabel}
            className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
          >
            <X aria-hidden="true" className="size-4" />
          </DialogClose>
        </div>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-line p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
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
      </DialogContent>
    </Dialog>
  );
}
