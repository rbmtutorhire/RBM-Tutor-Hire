import { forwardRef, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      data-slot="textarea"
      className={cn(
        'min-h-28 w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-base text-ink',
        'placeholder:text-ink-muted',
        'aria-[invalid=true]:border-danger',
        'disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-text',
        className,
      )}
      {...props}
    />
  );
});
