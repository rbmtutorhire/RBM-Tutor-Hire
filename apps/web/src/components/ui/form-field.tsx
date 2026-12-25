import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface FormFieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export function FormField({
  id,
  label,
  error,
  hint,
  optional = false,
  required = false,
  children,
  className,
}: FormFieldProps) {
  const describedBy =
    error === undefined ? (hint === undefined ? undefined : `${id}-hint`) : `${id}-error`;

  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error === undefined ? undefined : true,
        'aria-labelledby': `${id}-label`,
      })
    : children;

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <Label id={`${id}-label`} htmlFor={id}>
          {label}
        </Label>
        {required ? (
          <span className="text-xs text-ink-muted">Required</span>
        ) : optional ? (
          <span className="text-xs text-ink-muted">Optional</span>
        ) : null}
      </div>
      {control}
      {hint !== undefined && error === undefined ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error !== undefined ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
