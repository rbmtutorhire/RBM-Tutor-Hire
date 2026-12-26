import { forwardRef, type InputHTMLAttributes } from 'react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export const DateInput = forwardRef<HTMLInputElement, DateInputProps>(function DateInput(
  { className, ...props },
  ref,
) {
  return (
    <Input
      ref={ref}
      type="date"
      className={cn('w-full min-w-0', className)}
      {...props}
    />
  );
});
