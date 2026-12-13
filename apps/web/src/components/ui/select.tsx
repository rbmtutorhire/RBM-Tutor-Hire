import { forwardRef, type SelectHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        'h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink',
        'aria-[invalid=true]:border-danger',
        'disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-text',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
});
