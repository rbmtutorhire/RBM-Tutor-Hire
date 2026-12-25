import { Input as InputPrimitive } from '@base-ui/react/input';
import { forwardRef, type InputHTMLAttributes, type Ref } from 'react';

import { cn } from '@/lib/utils';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, type = 'text', ...props },
  ref,
) {
  return (
    <InputPrimitive
      ref={ref as Ref<HTMLElement>}
      type={type}
      data-slot="input"
      className={cn(
        'h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink',
        'placeholder:text-ink-muted',
        'aria-[invalid=true]:border-danger',
        'disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-text',
        className,
      )}
      {...props}
    />
  );
});
